import Dexie, { type Table, type Transaction } from 'dexie'
import { defaultAccounts, defaultCategories, defaultSettings } from './seed'
import type { Account, Budget, Category, Receipt, Recurring, Settings, Template, Trip, Txn } from './types'

/**
 * v2: drops the built-in subcategories and Family, and moves to line icons.
 * Entries keep their top-level category. Subcategories you added are kept.
 */
async function simplifyCategories(tx: Transaction) {
  const categories = tx.table<Category, string>('categories')
  // Built-in ids start with exp-/inc-; ones you create are random.
  const builtInSubs = new Set(
    (await categories.toArray()).filter((c) => c.parentId && /^(exp|inc)-/.test(c.id)).map((c) => c.id),
  )
  const strip = (ref: { subcategoryId?: string }) => {
    if (builtInSubs.has(ref.subcategoryId ?? '')) delete ref.subcategoryId
  }
  await tx.table<Txn, string>('transactions').toCollection().modify(strip)
  await tx.table<Template, string>('templates').toCollection().modify(strip)
  await tx.table<Recurring, string>('recurring').toCollection().modify((r) => strip(r.template))
  await categories.bulkDelete([...builtInSubs])

  const renamed: Record<string, string> = { 'exp-food': 'Food & Dining', 'exp-groceries': 'Groceries' }
  for (const next of defaultCategories()) {
    const current = await categories.get(next.id)
    if (!current) continue
    await categories.update(next.id, {
      icon: next.icon,
      color: next.color,
      order: next.order,
      name: renamed[next.id] === current.name ? next.name : current.name,
    })
  }

  const family = 'exp-family'
  const uses = await Promise.all([
    tx.table('transactions').where('categoryId').equals(family).count(),
    tx.table<Template, string>('templates').filter((t) => t.categoryId === family).count(),
    tx.table('budgets').where('categoryId').equals(family).count(),
    tx.table<Recurring, string>('recurring').filter((r) => r.template.categoryId === family).count(),
  ])
  if (uses.every((n) => n === 0)) await categories.delete(family)
}

/** v6: the black, white and lime look, with chart-safe category colours. */
async function restyle(tx: Transaction) {
  await tx.table('settings').toCollection().modify({ theme: 'dark' })
  const colors = new Map(defaultCategories().map((c) => [c.id, c.color]))
  await tx.table<Category, string>('categories').toCollection().modify((c) => {
    c.color = colors.get(c.parentId ?? c.id) ?? c.color
  })
}

export class MoneyDB extends Dexie {
  accounts!: Table<Account, string>
  categories!: Table<Category, string>
  transactions!: Table<Txn, string>
  trips!: Table<Trip, string>
  budgets!: Table<Budget, string>
  recurring!: Table<Recurring, string>
  templates!: Table<Template, string>
  receipts!: Table<Receipt, string>
  settings!: Table<Settings, string>

  constructor(name = 'moneymanager') {
    super(name)
    this.version(1).stores({
      accounts: 'id, order',
      categories: 'id, kind, parentId',
      transactions: 'id, date, accountId, toAccountId, categoryId, subcategoryId, tripId, merchant',
      trips: 'id',
      budgets: 'id, categoryId',
      recurring: 'id, nextDue',
      templates: 'id',
      receipts: 'id',
      settings: 'id',
    })
    this.version(2).stores({}).upgrade(simplifyCategories)
    this.version(6).stores({}).upgrade(restyle)
    this.on('populate', (tx) => {
      tx.table('categories').bulkAdd(defaultCategories())
      tx.table('accounts').bulkAdd(defaultAccounts())
      tx.table('settings').add({ ...defaultSettings })
    })
  }
}

export const db = new MoneyDB()
