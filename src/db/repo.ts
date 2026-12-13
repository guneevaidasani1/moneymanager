import { todayKey } from '../lib/date'
import { newId } from '../lib/id'
import { nextOccurrence } from '../lib/recurrence'
import { db } from './db'
import { demoData } from './demo'
import { defaultAccounts, defaultCategories, defaultSettings, FALLBACK_CATEGORY } from './seed'
import type { Category, Recurring, Settings, Trip, Txn } from './types'

export async function updateSettings(patch: Partial<Settings>) {
  await db.settings.update('app', patch)
}

/** `receipt`: a data URL to attach, null to remove, undefined to leave as is. */
export async function saveTxn(txn: Txn, receipt?: string | null) {
  await db.transaction('rw', db.transactions, db.receipts, db.settings, async () => {
    const next = { ...txn }
    if (receipt !== undefined) {
      if (next.receiptId) await db.receipts.delete(next.receiptId)
      delete next.receiptId
      if (receipt) {
        next.receiptId = newId()
        await db.receipts.add({ id: next.receiptId, data: receipt })
      }
    }
    await db.transactions.put(next)
    await db.settings.update('app', { lastAccountId: next.accountId })
  })
}

/** Deletes and returns a function that puts everything back. */
export async function deleteTxn(txn: Txn): Promise<() => Promise<void>> {
  const receipt = txn.receiptId ? await db.receipts.get(txn.receiptId) : undefined
  await db.transaction('rw', db.transactions, db.receipts, async () => {
    await db.transactions.delete(txn.id)
    if (receipt) await db.receipts.delete(receipt.id)
  })
  return () =>
    db.transaction('rw', db.transactions, db.receipts, async () => {
      await db.transactions.put(txn)
      if (receipt) await db.receipts.put(receipt)
    })
}

export async function isCategoryUsed(id: string): Promise<boolean> {
  const counts = await Promise.all([
    db.transactions.where('categoryId').equals(id).count(),
    db.transactions.where('subcategoryId').equals(id).count(),
    db.templates.filter((t) => t.categoryId === id || t.subcategoryId === id).count(),
    db.budgets.where('categoryId').equals(id).count(),
    db.recurring.filter((r) => r.template.categoryId === id || r.template.subcategoryId === id).count(),
  ])
  return counts.some((n) => n > 0)
}

type Ref = { categoryId?: string; subcategoryId?: string }

/** Rewrites category references held by transactions, favourites and recurring items. */
async function remapRefs(fix: (ref: Ref) => void) {
  const touches = (ref: Ref) => {
    const copy = { categoryId: ref.categoryId, subcategoryId: ref.subcategoryId }
    fix(copy)
    return copy.categoryId !== ref.categoryId || copy.subcategoryId !== ref.subcategoryId
  }
  await db.transactions.filter(touches).modify((t) => fix(t))
  await db.templates.filter(touches).modify((t) => fix(t))
  await db.recurring.filter((r) => touches(r.template)).modify((r) => fix(r.template))
}

const catTables = () => [db.categories, db.transactions, db.templates, db.budgets, db.recurring]

/** Moves everything in `sourceId` into `targetId`, then removes the source. */
export async function mergeCategory(sourceId: string, targetId: string) {
  if (sourceId === targetId) return
  await db.transaction('rw', catTables(), async () => {
    const source = await db.categories.get(sourceId)
    const target = await db.categories.get(targetId)
    if (!source || !target || source.kind !== target.kind || source.parentId || target.parentId) return

    const targetSubs = await db.categories.where('parentId').equals(targetId).toArray()
    const byName = new Map(targetSubs.map((s) => [s.name.toLowerCase(), s.id]))
    const duplicate = new Map<string, string>()
    let order = targetSubs.length
    for (const sub of await db.categories.where('parentId').equals(sourceId).toArray()) {
      const twin = byName.get(sub.name.toLowerCase())
      if (twin) {
        duplicate.set(sub.id, twin)
        await db.categories.delete(sub.id)
      } else {
        await db.categories.update(sub.id, { parentId: targetId, color: target.color, order: order++ })
      }
    }
    await remapRefs((ref) => {
      if (ref.categoryId === sourceId) ref.categoryId = targetId
      const twin = duplicate.get(ref.subcategoryId ?? '')
      if (twin) ref.subcategoryId = twin
    })

    // One budget per category: add the source's limit to the target's.
    const [from] = await db.budgets.where('categoryId').equals(sourceId).toArray()
    if (from) {
      const [to] = await db.budgets.where('categoryId').equals(targetId).toArray()
      if (to) {
        await db.budgets.update(to.id, { amount: to.amount + from.amount })
        await db.budgets.delete(from.id)
      } else await db.budgets.update(from.id, { categoryId: targetId })
    }
    await db.categories.delete(sourceId)
  })
}

/** Removes a subcategory; its entries stay under the parent category. */
export async function deleteSubcategory(id: string) {
  await db.transaction('rw', catTables(), async () => {
    await remapRefs((ref) => {
      if (ref.subcategoryId === id) delete ref.subcategoryId
    })
    await db.categories.delete(id)
  })
}

/**
 * Removes a category. Anything filed under it moves to `moveTo`
 * (default: Other); its subcategories and budget are dropped.
 */
export async function removeCategory(id: string, moveTo?: string) {
  await db.transaction('rw', catTables(), async () => {
    const category = await db.categories.get(id)
    if (!category || category.parentId) return
    const fallback = FALLBACK_CATEGORY[category.kind]
    if (id === fallback) throw new Error("Other can't be removed")
    for (const sub of await db.categories.where('parentId').equals(id).toArray()) {
      await deleteSubcategory(sub.id)
    }
    await db.budgets.where('categoryId').equals(id).delete()
    if (await isCategoryUsed(id)) await mergeCategory(id, moveTo ?? fallback)
    // Also covers a merge that was skipped because the target doesn't exist.
    if (await isCategoryUsed(id)) throw new Error('Choose where to move its entries')
    await db.categories.delete(id)
  })
}

/** Swaps a category with its neighbour among its siblings. */
export async function moveCategory(category: Category, dir: 1 | -1) {
  await db.transaction('rw', db.categories, async () => {
    const siblings = (await db.categories.where('kind').equals(category.kind).toArray())
      .filter((c) => c.parentId === category.parentId)
      .sort((a, b) => a.order - b.order)
    const i = siblings.findIndex((c) => c.id === category.id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= siblings.length) return
    ;[siblings[i], siblings[j]] = [siblings[j], siblings[i]]
    await Promise.all(siblings.map((c, order) => db.categories.update(c.id, { order })))
  })
}

export async function isAccountUsed(id: string): Promise<boolean> {
  const counts = await Promise.all([
    db.transactions.where('accountId').equals(id).count(),
    db.transactions.where('toAccountId').equals(id).count(),
    db.templates.filter((t) => t.accountId === id).count(),
    db.recurring.filter((r) => r.template.accountId === id || r.template.toAccountId === id).count(),
  ])
  return counts.some((n) => n > 0)
}

export async function loadDemo() {
  const demo = demoData(new Date())
  await db.transaction('rw', db.tables, async () => {
    await db.accounts.bulkPut(demo.accounts)
    await db.trips.bulkPut(demo.trips)
    // Never replace a budget you set yourself.
    const mine = new Set((await db.budgets.filter((b) => !b.isDemo).toArray()).map((b) => b.categoryId))
    await db.budgets.bulkPut(demo.budgets.filter((b) => !mine.has(b.categoryId)))
    await db.recurring.bulkPut(demo.recurring)
    await db.templates.bulkPut(demo.templates)
    await db.transactions.bulkPut(demo.transactions)
    await db.settings.update('app', { demoOffered: true })
  })
}

/** Removes demo rows, keeping anything your own entries depend on. */
export async function clearDemo() {
  await db.transaction('rw', db.tables, async () => {
    await db.transactions.filter((t) => !!t.isDemo).delete()
    await db.templates.filter((t) => !!t.isDemo).delete()
    await db.budgets.filter((b) => !!b.isDemo).delete()
    await db.recurring.filter((r) => !!r.isDemo).delete()
    const demoTrips = new Set((await db.trips.filter((t) => !!t.isDemo).toArray()).map((t) => t.id))
    await db.transactions.filter((t) => demoTrips.has(t.tripId ?? '')).modify((t) => void delete t.tripId)
    await db.trips.bulkDelete([...demoTrips])
    for (const account of await db.accounts.filter((a) => !!a.isDemo).toArray()) {
      if (await isAccountUsed(account.id)) {
        await db.accounts.update(account.id, { isDemo: false, startingBalance: 0 })
      } else await db.accounts.delete(account.id)
    }
    await db.settings.update('app', { demoOffered: true })
  })
}

export async function wipeAll() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    await db.categories.bulkAdd(defaultCategories())
    await db.accounts.bulkAdd(defaultAccounts())
    await db.settings.add({ ...defaultSettings, demoOffered: true })
  })
}

/** Only one trip can be active at a time. */
export async function saveTrip(trip: Trip) {
  await db.transaction('rw', db.trips, async () => {
    if (trip.active) await db.trips.toCollection().modify({ active: false })
    await db.trips.put(trip)
  })
}

/** The entries stay; they just lose the tag. */
export async function deleteTrip(id: string) {
  await db.transaction('rw', db.trips, db.transactions, async () => {
    await db.transactions.where('tripId').equals(id).modify((t) => void delete t.tripId)
    await db.trips.delete(id)
  })
}

/** `amount` of 0 removes the budget. `categoryId` undefined is the overall budget. */
export async function setBudget(categoryId: string | undefined, amount: number) {
  await db.transaction('rw', db.budgets, async () => {
    const old = await db.budgets.filter((b) => b.categoryId === categoryId).primaryKeys()
    await db.budgets.bulkDelete(old)
    if (amount > 0) await db.budgets.add({ id: newId(), categoryId, amount })
  })
}

/** The id is fixed per date, so the same payment can never be added twice. */
function fromRecurring(item: Recurring, date: string): Txn {
  return { ...item.template, id: `rec-${item.id}-${date}`, recurringId: item.id, date, time: '09:00', createdAt: Date.now() }
}

/** Adds every automatic payment that has fallen due, and returns the new ones. */
export async function runRecurring(today = todayKey()): Promise<Txn[]> {
  return db.transaction('rw', db.recurring, db.transactions, async () => {
    const created: Txn[] = []
    for (const item of await db.recurring.toArray()) {
      if (!item.autoCreate) continue
      let due = item.nextDue
      // The cap guards against a mistyped start date decades ago.
      for (let i = 0; due <= today && i < 1000; i++) {
        const txn = fromRecurring(item, due)
        if (!(await db.transactions.get(txn.id))) {
          await db.transactions.add(txn)
          created.push(txn)
        }
        due = nextOccurrence(item.startDate, item.frequency, due)
      }
      if (due !== item.nextDue) await db.recurring.update(item.id, { nextDue: due })
    }
    return created
  })
}

/**
 * Settles one "ask me" payment: adds it (`add`) or skips it.
 * `due` must still be the pending date, so a double tap does nothing.
 */
export async function settleRecurring(id: string, due: string, add: boolean): Promise<Txn | undefined> {
  return db.transaction('rw', db.recurring, db.transactions, async () => {
    const item = await db.recurring.get(id)
    if (!item || item.nextDue !== due) return undefined
    const txn = add ? fromRecurring(item, due) : undefined
    if (txn) await db.transactions.put(txn)
    await db.recurring.update(id, { nextDue: nextOccurrence(item.startDate, item.frequency, due) })
    return txn
  })
}

