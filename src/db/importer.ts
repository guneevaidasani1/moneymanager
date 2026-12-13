import { balances } from '../lib/balance'
import { hash } from '../lib/hash'
import { newId } from '../lib/id'
import { keywordCategory, NEW, norm, planKey, shopIn, type AccountPlan, type CategoryPlan } from '../lib/mapping'
import { parseAmount } from '../lib/money'
import type { Row } from '../lib/sheet'
import { db } from './db'
import { isAccountUsed, isCategoryUsed } from './repo'
import type { Account, Category, Trip, Txn } from './types'

export interface ImportResult {
  added: number
  /** Rows already imported from an earlier run. */
  duplicates: number
  txnIds: string[]
  accountIds: string[]
  categoryIds: string[]
  tripIds: string[]
  /** Starting balances changed on accounts that already existed. */
  previous: { id: string; startingBalance: number }[]
}

/**
 * Saves the rows using the reviewed plans. Each row's id comes from its
 * contents, so importing the same file twice adds nothing.
 */
export async function applyImport(rows: Row[], categoryPlans: CategoryPlan[], accountPlans: AccountPlan[]): Promise<ImportResult> {
  const result: ImportResult = { added: 0, duplicates: 0, txnIds: [], accountIds: [], categoryIds: [], tripIds: [], previous: [] }

  await db.transaction('rw', db.tables, async () => {
    const settings = (await db.settings.get('app'))!
    const accounts = await db.accounts.toArray()
    const categories = await db.categories.toArray()
    const trips = await db.trips.toArray()

    // Accounts
    const accountId = new Map<string, string>()
    let order = Math.max(-1, ...accounts.map((a) => a.order))
    for (const plan of accountPlans) {
      if (plan.target !== NEW) {
        accountId.set(plan.source, plan.target)
        continue
      }
      const foreign = plan.currency !== settings.currency
      const account: Account = {
        id: newId(), name: plan.source, type: plan.type, currency: plan.currency,
        startingBalance: 0, rateToBase: foreign ? Number(plan.rate) || 1 : 1, order: ++order, archived: false,
      }
      await db.accounts.add(account)
      accountId.set(plan.source, account.id)
      result.accountIds.push(account.id)
    }

    // Categories and trips
    const plans = new Map(categoryPlans.map((p) => [p.key, p]))
    const categoryId = new Map<string, string>()
    const tripId = new Map<string, string>()
    const topIds = new Set(categories.filter((c) => !c.parentId).map((c) => c.id))
    let categoryOrder = Math.max(-1, ...categories.map((c) => c.order))
    for (const plan of categoryPlans) {
      let target = plan.target
      if (target === NEW) {
        const existing = categories.find((c) => !c.parentId && c.kind === plan.kind && norm(c.name) === norm(plan.source))
        const category: Category = existing ?? {
          id: newId(), kind: plan.kind, parentId: null, name: plan.source, icon: 'other', color: '#7c7c84',
          order: ++categoryOrder, hidden: false, essential: false,
        }
        if (!existing) {
          await db.categories.add(category)
          categories.push(category)
          result.categoryIds.push(category.id)
        }
        target = category.id
        topIds.add(target)
      }
      categoryId.set(plan.key, target)

      const name = plan.trip.trim()
      if (!name || tripId.has(norm(name))) continue
      let trip: Trip | undefined = trips.find((t) => norm(t.name) === norm(name))
      if (!trip) {
        const dates = rows.filter((r) => norm(plans.get(planKey(r))?.trip ?? '') === norm(name)).map((r) => r.date).sort()
        trip = { id: newId(), name, emoji: '✈️', startDate: dates[0], endDate: dates.at(-1), active: false }
        await db.trips.add(trip)
        result.tripIds.push(trip.id)
      }
      tripId.set(norm(name), trip.id)
    }

    // Transactions
    const seen = new Map<string, number>()
    const stored = new Set((await db.transactions.toCollection().primaryKeys()) as string[])
    const now = Date.now()
    const fresh: Txn[] = []
    for (const [i, row] of rows.entries()) {
      const print = [row.date, row.time, row.type, row.amount, row.account, row.toAccount, row.category, row.subcategory, row.note].join('|')
      const n = seen.get(print) ?? 0
      seen.set(print, n + 1)
      const id = `imp-${hash(print)}-${n}`
      if (stored.has(id)) {
        result.duplicates++
        continue
      }
      const txn: Txn = {
        id, type: row.type, amount: row.amount, accountId: accountId.get(row.account)!,
        date: row.date, time: row.time, createdAt: now + i,
      }
      let note = row.note
      if (row.type === 'transfer') {
        txn.toAccountId = accountId.get(row.toAccount!)
        txn.toAmount = row.toAmount ?? row.amount
        if (txn.toAccountId === txn.accountId) continue
      } else {
        const plan = plans.get(planKey(row))!
        txn.categoryId = categoryId.get(plan.key)!
        const subShop = row.subcategory ? shopIn(row.subcategory) : undefined
        const shop = shopIn(row.note) ?? subShop
        // A subcategory that isn't a shop name is kept as part of the note.
        if (row.subcategory && !subShop) note = [row.subcategory, note].filter(Boolean).join(' · ')
        // Inside a trip, or with no real category, the note says more than the old name did.
        if (plan.trip || plan.reason === 'unsure' && txn.categoryId === plan.target) {
          const guess = shop?.[1] ?? keywordCategory(`${row.subcategory ?? ''} ${row.note}`, plan.kind)
          if (guess && topIds.has(guess)) txn.categoryId = guess
        }
        txn.merchant = plan.merchant.trim() || shop?.[0]
        if (plan.trip.trim()) txn.tripId = tripId.get(norm(plan.trip.trim()))
        // Don't lose an old name that has nowhere else to live.
        if (plan.reason === 'unsure' && plan.target !== NEW && !plan.trip && !plan.merchant && row.category) {
          note = [row.category, note].filter(Boolean).join(' · ')
        }
      }
      if (note) txn.note = note
      fresh.push(txn)
    }
    await db.transactions.bulkAdd(fresh)
    result.added = fresh.length
    result.txnIds = fresh.map((t) => t.id)

    // Work back from today's balance to each account's starting balance, counting everything in it.
    for (const plan of accountPlans) {
      const account = await db.accounts.get(accountId.get(plan.source)!)
      const today = plan.balance.trim() ? parseAmount(plan.balance) : null
      if (today === null || !account) continue
      const net = balances([{ ...account, startingBalance: 0 }], await db.transactions.toArray()).get(account.id)!
      if (!result.accountIds.includes(account.id)) result.previous.push({ id: account.id, startingBalance: account.startingBalance })
      await db.accounts.update(account.id, { startingBalance: today - net })
    }
  })
  return result
}

/** Takes back one import, keeping anything you've since used elsewhere. */
export async function undoImport(result: ImportResult) {
  await db.transaction('rw', db.tables, async () => {
    await db.transactions.bulkDelete(result.txnIds)
    for (const a of result.previous) await db.accounts.update(a.id, { startingBalance: a.startingBalance })
    for (const id of result.tripIds) {
      if (!(await db.transactions.where('tripId').equals(id).count())) await db.trips.delete(id)
    }
    for (const id of result.accountIds) {
      if (!(await isAccountUsed(id))) await db.accounts.delete(id)
    }
    for (const id of result.categoryIds) {
      if (!(await isCategoryUsed(id))) await db.categories.delete(id)
    }
  })
}
