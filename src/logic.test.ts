import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, MoneyDB } from './db/db'
import { clearDemo, deleteSubcategory, deleteTxn, loadDemo, mergeCategory, removeCategory, saveTxn, wipeAll } from './db/repo'
import type { Txn } from './db/types'
import { balances, totalInBase } from './lib/balance'
import { breakdown, formatShare } from './lib/breakdown'
import { evaluate, pressKey } from './lib/calc'
import { csvCell } from './lib/csv'
import { periodRange, shiftAnchor } from './lib/date'
import { formatMoney, parseAmount } from './lib/money'
import { merchantIndex, mostUsed } from './lib/suggest'

const txn = (over: Partial<Txn>): Txn => ({
  id: 't1', type: 'expense', amount: 10000, accountId: 'acc-cash', categoryId: 'exp-food', date: '2026-12-13', time: '10:00', createdAt: 1, ...over,
})

describe('money and calculator', () => {
  it('uses Indian grouping and only shows paise when present', () => {
    expect(formatMoney(10000000)).toBe('₹1,00,000')
    expect(formatMoney(5555)).toBe('₹55.55')
    expect(parseAmount('1,00,000.50')).toBe(10000050)
    expect(parseAmount('abc')).toBeNull()
  })
  it('evaluates with precedence and no float drift', () => {
    expect(evaluate('450+120')).toBe(57000)
    expect(evaluate('100+50×2')).toBe(20000)
    expect(evaluate('0.1+0.2')).toBe(30)
    expect(evaluate('450+')).toBe(45000)
    expect(evaluate('1÷0')).toBeNull()
    expect(evaluate('')).toBeNull()
  })
  it('guards keypad input', () => {
    expect(pressKey('12', '+')).toBe('12+')
    expect(pressKey('12+', '×')).toBe('12×')
    expect(pressKey('1.55', '5')).toBe('1.55')
    expect(pressKey('0', '5')).toBe('5')
    expect(pressKey('', '.')).toBe('0.')
  })
})

describe('periods', () => {
  const calendar = { weekStart: 1 as const, monthStartDay: 1 }
  const payday = { weekStart: 0 as const, monthStartDay: 25 }
  it('respects week start', () => {
    expect(periodRange('week', '2026-12-13', calendar)).toEqual({ start: '2026-12-07', end: '2026-12-13' })
    expect(periodRange('week', '2026-12-13', payday)).toEqual({ start: '2026-12-13', end: '2026-12-19' })
  })
  it('respects a month that starts on the 25th, across years', () => {
    expect(periodRange('month', '2027-01-10', payday)).toEqual({ start: '2026-12-25', end: '2027-01-24' })
    expect(periodRange('month', '2026-12-25', payday)).toEqual({ start: '2026-12-25', end: '2027-01-24' })
    expect(shiftAnchor('month', '2027-01-10', -1, payday)).toBe('2026-11-25')
    expect(shiftAnchor('month', '2027-01-10', 1, payday)).toBe('2027-01-25')
    expect(shiftAnchor('month', '2027-01-31', 1, calendar)).toBe('2027-02-01')
  })
})

describe('balances and suggestions', () => {
  it('handles transfers across currencies', async () => {
    await wipeAll()
    const accounts = [...(await db.accounts.toArray()), { id: 'aed', name: 'AED', type: 'cash' as const, currency: 'AED', startingBalance: 0, rateToBase: 23, order: 9, archived: false }]
    const map = balances(accounts, [txn({ type: 'transfer', accountId: 'acc-bank', toAccountId: 'aed', amount: 230000, toAmount: 10000 })])
    expect(map.get('acc-bank')).toBe(-230000)
    expect(map.get('aed')).toBe(10000)
    expect(totalInBase(accounts, map)).toBe(0)
  })
  it('remembers the last category per merchant and ranks most used', async () => {
    await wipeAll()
    const categories = await db.categories.toArray()
    const list = [
      txn({ id: 'a', merchant: 'Instamart', categoryId: 'exp-food', date: '2026-01-01' }),
      txn({ id: 'b', merchant: 'instamart', categoryId: 'exp-groceries' }),
    ]
    expect(merchantIndex(list, 'expense').get('instamart')?.categoryId).toBe('exp-groceries')
    const tiles = mostUsed(list, categories, 'expense')
    expect(tiles).toHaveLength(6)
    expect(tiles.slice(0, 2).map((t) => t.categoryId)).toContain('exp-groceries')
  })
  it('totals categories in the default currency, largest first', async () => {
    await wipeAll()
    const accounts = new Map((await db.accounts.toArray()).map((a) => [a.id, a]))
    accounts.set('aed', { ...accounts.get('acc-cash')!, id: 'aed', currency: 'AED', rateToBase: 23 })
    const categories = new Map((await db.categories.toArray()).map((c) => [c.id, c]))
    const { total, rows } = breakdown(
      [txn({ amount: 1000 }), txn({ id: 'b', categoryId: 'exp-travel', accountId: 'aed', amount: 100 }), txn({ id: 'c', amount: 500 })],
      accounts,
      categories,
    )
    expect(total).toBe(3800)
    expect(rows.map((r) => [r.id, r.total])).toEqual([['exp-travel', 2300], ['exp-food', 1500]])
    expect(rows[0].subs).toEqual([])
    expect(formatShare(0.004)).toBe('<1%')
  })
  it('neutralises spreadsheet formulas in CSV', () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('a, "b"')).toBe('"a, ""b"""')
  })
})

describe('database', () => {
  beforeEach(wipeAll)

  it('seeds every default category with unique ids', async () => {
    const all = await db.categories.toArray()
    expect(all.filter((c) => c.kind === 'expense')).toHaveLength(19)
    expect(all.some((c) => c.parentId || c.id === 'exp-family')).toBe(false)
    expect(all.filter((c) => c.kind === 'income')).toHaveLength(10)
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length)
  })

  it('saves, deletes and restores a transaction with its receipt', async () => {
    await saveTxn(txn({}), 'data:image/jpeg;base64,AAAA')
    const stored = (await db.transactions.get('t1'))!
    const undo = await deleteTxn(stored)
    expect(await db.transactions.count()).toBe(0)
    expect(await db.receipts.count()).toBe(0)
    await undo()
    expect(await db.transactions.get('t1')).toEqual(stored)
    expect(await db.receipts.count()).toBe(1)
  })

  it('merges a category, folding in same-named subcategories and budgets', async () => {
    await db.categories.add({ id: 'food-r', kind: 'expense', parentId: 'exp-food', name: 'Restaurants', icon: 'x', color: '#000000', order: 0, hidden: false, essential: false })
    await db.categories.add({ id: 'x', kind: 'expense', parentId: null, name: 'Old food', icon: 'x', color: '#000000', order: 99, hidden: false, essential: false })
    await db.categories.add({ id: 'x-r', kind: 'expense', parentId: 'x', name: 'restaurants', icon: 'x', color: '#000000', order: 0, hidden: false, essential: false })
    await db.transactions.add(txn({ categoryId: 'x', subcategoryId: 'x-r' }))
    await db.budgets.bulkAdd([{ id: 'b1', categoryId: 'x', amount: 100 }, { id: 'b2', categoryId: 'exp-food', amount: 200 }])
    await mergeCategory('x', 'exp-food')
    expect(await db.transactions.get('t1')).toMatchObject({ categoryId: 'exp-food', subcategoryId: 'food-r' })
    expect(await db.categories.get('x')).toBeUndefined()
    expect(await db.categories.get('x-r')).toBeUndefined()
    expect(await db.budgets.toArray()).toEqual([{ id: 'b2', categoryId: 'exp-food', amount: 300 }])
  })

  it('keeps entries when a subcategory is deleted', async () => {
    await db.categories.add({ id: 'food-r', kind: 'expense', parentId: 'exp-food', name: 'Restaurants', icon: 'x', color: '#000000', order: 0, hidden: false, essential: false })
    await db.transactions.add(txn({ subcategoryId: 'food-r' }))
    await deleteSubcategory('food-r')
    const after = await db.transactions.get('t1')
    expect(after?.categoryId).toBe('exp-food')
    expect(after?.subcategoryId).toBeUndefined()
  })

  it('clears demo data but keeps your own entries', async () => {
    await loadDemo()
    expect(await db.transactions.count()).toBeGreaterThan(100)
    await saveTxn(txn({ id: 'mine', accountId: 'demo-upi', tripId: 'demo-trip-coorg' }))
    await clearDemo()
    expect((await db.transactions.toArray()).map((t) => t.id)).toEqual(['mine'])
    expect((await db.transactions.get('mine'))?.tripId).toBeUndefined()
    expect((await db.accounts.toArray()).map((a) => a.id).sort()).toEqual(['acc-bank', 'acc-cash', 'demo-upi'])
    expect(await db.trips.count()).toBe(0)
  })

  it('removes a category that is in use, moving its entries', async () => {
    await db.transactions.add(txn({ categoryId: 'exp-shopping' }))
    await db.budgets.add({ id: 'b', categoryId: 'exp-shopping', amount: 100 })
    await removeCategory('exp-shopping')
    expect((await db.transactions.get('t1'))?.categoryId).toBe('exp-other')
    expect(await db.categories.get('exp-shopping')).toBeUndefined()
    expect(await db.budgets.count()).toBe(0)
    await removeCategory('exp-fun', 'exp-food')
    await expect(removeCategory('exp-other')).rejects.toThrow()
  })
})

describe('upgrading an existing database', () => {
  it('drops built-in subcategories and keeps your entries and your own additions', async () => {
    const old = new Dexie('upgrade')
    old.version(1).stores({
      accounts: 'id, order', categories: 'id, kind, parentId',
      transactions: 'id, date, accountId, toAccountId, categoryId, subcategoryId, tripId, merchant',
      trips: 'id', budgets: 'id, categoryId', recurring: 'id, nextDue', templates: 'id', receipts: 'id', settings: 'id',
    })
    const cat = (id: string, name: string, parentId: string | null = null) =>
      ({ id, name, parentId, kind: 'expense', icon: '🍔', color: '#000000', order: 0, hidden: false, essential: false })
    await old.table('categories').bulkAdd([
      cat('exp-food', 'Food & Dining'), cat('exp-food-food-delivery', 'Food Delivery', 'exp-food'),
      cat('abc123', 'Office lunch', 'exp-food'), cat('exp-family', 'Family'), cat('exp-groceries', 'My groceries'),
    ])
    await old.table('transactions').bulkAdd([
      txn({ subcategoryId: 'exp-food-food-delivery' }),
      txn({ id: 't2', subcategoryId: 'abc123' }),
    ])
    old.close()

    const upgraded = new MoneyDB('upgrade')
    const after = new Map((await upgraded.categories.toArray()).map((c) => [c.id, c]))
    expect((await upgraded.settings.get('app'))?.theme ?? 'dark').toBe('dark')
    expect(after.get('exp-food')).toMatchObject({ name: 'Food & Restaurants', icon: 'food', color: '#e76624' })
    expect(after.get('exp-groceries')?.name).toBe('My groceries')
    expect(after.has('exp-food-food-delivery')).toBe(false)
    expect(after.has('exp-family')).toBe(false)
    expect(after.has('abc123')).toBe(true)
    expect((await upgraded.transactions.get('t1'))?.subcategoryId).toBeUndefined()
    expect((await upgraded.transactions.get('t1'))?.categoryId).toBe('exp-food')
    expect((await upgraded.transactions.get('t2'))?.subcategoryId).toBe('abc123')
    upgraded.close()
  })
})
