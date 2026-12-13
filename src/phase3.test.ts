import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db/db'
import { applyImport, undoImport } from './db/importer'
import { clearDemo, deleteTrip, isAccountUsed, loadDemo, runRecurring, saveTrip, setBudget, settleRecurring, wipeAll } from './db/repo'
import type { Recurring, Txn } from './db/types'
import { budgetProgress, crossings, level } from './lib/budget'
import { planAccounts, planCategories } from './lib/mapping'
import { nextOccurrence, occurrence } from './lib/recurrence'
import { detectDateOrder, extractRows, parseCsv, parseDate, parseMoney, readTable, type Sheet } from './lib/sheet'

const item = (over: Partial<Recurring> = {}): Recurring => ({
  id: 'r1', name: 'Rent', frequency: 'monthly', startDate: '2026-01-31', nextDue: '2026-01-31', autoCreate: true,
  template: { type: 'expense', amount: 100000, accountId: 'acc-bank', categoryId: 'exp-bills', note: 'Rent' }, ...over,
})
const txn = (over: Partial<Txn>): Txn => ({
  id: 't', type: 'expense', amount: 100, accountId: 'acc-cash', categoryId: 'exp-food', date: '2026-12-10', time: '10:00', createdAt: 1, ...over,
})

beforeEach(wipeAll)

describe('regular payments', () => {
  it('keeps the day of month through short months and leap years', () => {
    expect([1, 2, 3].map((n) => occurrence('2026-01-31', 'monthly', n))).toEqual(['2026-02-28', '2026-03-31', '2026-04-30'])
    expect(occurrence('2028-02-29', 'yearly', 1)).toBe('2029-02-28')
    expect(occurrence('2028-02-29', 'yearly', 4)).toBe('2032-02-29')
    expect(nextOccurrence('2026-01-31', 'monthly', '2026-02-28')).toBe('2026-03-31')
    expect(nextOccurrence('2026-12-01', 'weekly', '2026-12-08')).toBe('2026-12-15')
    expect(nextOccurrence('2020-01-01', 'daily', '2026-12-13')).toBe('2026-12-14')
  })
  it('catches up once, even when run twice at the same moment', async () => {
    await db.recurring.add(item())
    const [a, b] = await Promise.all([runRecurring('2026-04-15'), runRecurring('2026-04-15')])
    expect(a.length + b.length).toBe(3)
    expect((await db.transactions.toArray()).map((t) => t.date).sort()).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
    expect((await db.recurring.get('r1'))?.nextDue).toBe('2026-04-30')
    expect((await db.settings.get('app'))?.lastAccountId).toBeUndefined()
  })
  it('waits for you on "ask me" items, and a double tap does nothing', async () => {
    await db.recurring.add(item({ autoCreate: false }))
    expect(await runRecurring('2026-04-15')).toEqual([])
    await Promise.all([settleRecurring('r1', '2026-01-31', true), settleRecurring('r1', '2026-01-31', true)])
    expect(await db.transactions.count()).toBe(1)
    await settleRecurring('r1', '2026-02-28', false)
    expect(await db.transactions.count()).toBe(1)
    expect((await db.recurring.get('r1'))?.nextDue).toBe('2026-03-31')
    expect(await isAccountUsed('acc-bank')).toBe(true)
  })
})

describe('budgets and trips', () => {
  it('turns orange at 80% and red at 100%, and reports each crossing once', async () => {
    expect([level(79, 100), level(80, 100), level(99, 100), level(100, 100)]).toEqual(['ok', 'warn', 'warn', 'over'])
    await setBudget('exp-food', 1000)
    await setBudget('exp-food', 2000)
    const ctx = {
      budgets: await db.budgets.toArray(),
      accountById: new Map((await db.accounts.toArray()).map((a) => [a.id, a])),
      categoryById: new Map((await db.categories.toArray()).map((c) => [c.id, c])),
      settings: (await db.settings.get('app'))!,
    }
    expect(ctx.budgets).toHaveLength(1)
    const before = [txn({ amount: 1500 })]
    const after = [...before, txn({ id: 'u', amount: 200 })]
    expect(crossings(before, after, ctx, '2026-12-13')).toEqual(['Food & Restaurants budget 85% used'])
    expect(crossings(after, [...after, txn({ id: 'v', amount: 10 })], ctx, '2026-12-13')).toEqual([])
    expect(budgetProgress([txn({ date: '2026-11-30', amount: 1500 })], ctx, '2026-12-13')[0].spent).toBe(0)
  })
  it('allows one active trip and keeps entries when a trip is deleted', async () => {
    await saveTrip({ id: 'a', name: 'A', emoji: 'x', active: true })
    await saveTrip({ id: 'b', name: 'B', emoji: 'x', active: true })
    expect((await db.trips.toArray()).filter((t) => t.active).map((t) => t.id)).toEqual(['b'])
    await db.transactions.add(txn({ tripId: 'b' }))
    await deleteTrip('b')
    expect((await db.transactions.get('t'))?.tripId).toBeUndefined()
  })
  it('clears demo budgets and payments but not yours', async () => {
    await setBudget(undefined, 5000)
    await db.recurring.add(item())
    await loadDemo()
    expect((await db.budgets.toArray()).filter((b) => !b.categoryId)).toHaveLength(1)
    await clearDemo()
    expect((await db.budgets.toArray()).map((b) => b.amount)).toEqual([5000])
    expect((await db.recurring.toArray()).map((r) => r.id)).toEqual(['r1'])
  })
})

/** Shaped like an export from the old app, using its category names. */
const oldExport: Sheet = {
  sheet: 'Transactions',
  data: [
    ['My export', null, null, null, null],
    ['Date', 'Category', 'Account', 'Amount', 'Note', 'Type'],
    ['28/11/2026', 'subscriptions', 'Total', 998, 'Airtel international', 'Expense'],
    ['26/11/2026', 'Travel', 'Total', '₹1,133', 'Cab to airport', 'Expense'],
    ['25/11/2026', 'Instamart', 'Total', 615, null, 'Expense'],
    ['20/11/2026', 'Coorg', 'Total', 4800, 'Bus', 'Expense'],
    ['21/11/2026', 'Coorg', 'Total', 1850, 'Dinner in Madikeri', 'Expense'],
    ['02/11/2026', 'Amazon', 'Cash', 1294, null, 'Expense'],
    ['03/11/2026', 'HAIRCUT', 'Cash', 300, null, 'Expense'],
    ['04/11/2026', 'Cycle repair', 'Cash', 200, null, 'Expense'],
    ['05/11/2026', 'Zorbing', 'Cash', 55.55, null, 'Expense'],
    ['01/11/2026', 'Salary', 'Total', 85000, null, 'Income'],
    [null, null, null, 95000, 'Total', null],
  ],
}

describe('importing', () => {
  it('reads dates, money and CSV in the usual forms', () => {
    expect(parseDate('November 28, 2026', 'dmy')?.date).toBe('2026-11-28')
    expect(parseDate('12/13/2026 20:10', 'mdy')).toEqual({ date: '2026-12-13', time: '20:10' })
    expect(parseDate(new Date(Date.UTC(2026, 10, 28)), 'dmy')?.date).toBe('2026-11-28')
    expect(parseDate('31/02/2026', 'dmy')).toBeNull()
    expect([parseMoney('₹1,00,000.50'), parseMoney('-55.55'), parseMoney('1.234,50'), parseMoney('abc')]).toEqual([10000050, -5555, 123450, null])
    expect(parseCsv('a;b\n"x;y";2\n')).toEqual([['a', 'b'], ['x;y', '2']])
  })
  it('finds the columns and sorts old categories into categories, trips and shops', async () => {
    const table = readTable(oldExport)!
    expect(detectDateOrder([table])).toEqual({ order: 'dmy', certain: true })
    const { rows, skipped } = extractRows([table], 'dmy')
    expect([rows.length, skipped]).toEqual([10, 1])
    const plans = new Map(planCategories(rows, await db.categories.toArray()).map((p) => [p.source, p]))
    expect(plans.get('subscriptions')?.target).toBe('exp-subs')
    expect(plans.get('Travel')?.target).toBe('exp-travel')
    expect(plans.get('Instamart')).toMatchObject({ target: 'exp-groceries', merchant: 'Instamart' })
    expect(plans.get('Amazon')).toMatchObject({ target: 'exp-shopping', merchant: 'Amazon' })
    expect(plans.get('Coorg')).toMatchObject({ target: 'exp-travel', trip: 'Coorg' })
    expect(plans.get('HAIRCUT')?.target).toBe('exp-care')
    expect(plans.get('Cycle repair')?.target).toBe('exp-transport')
    expect(plans.get('Zorbing')).toMatchObject({ target: 'exp-other', reason: 'unsure' })
    expect(plans.get('Salary')?.target).toBe('inc-salary')
  })
  it('imports once, keeps old names it could not place, and can be undone', async () => {
    const { rows } = extractRows([readTable(oldExport)!], 'dmy')
    const categories = planCategories(rows, await db.categories.toArray())
    const accounts = planAccounts(rows, await db.accounts.toArray(), 'INR')
    accounts.find((a) => a.source === 'Total')!.balance = '12,345.67'
    const first = await applyImport(rows, categories, accounts)
    expect(first.added).toBe(10)
    const all = await db.transactions.toArray()
    const trip = (await db.trips.toArray())[0]
    expect(trip).toMatchObject({ name: 'Coorg', startDate: '2026-11-20', endDate: '2026-11-21' })
    expect(all.find((t) => t.note === 'Dinner in Madikeri')).toMatchObject({ categoryId: 'exp-food', tripId: trip.id })
    expect(all.find((t) => t.note === 'Airtel international')?.merchant).toBe('Airtel')
    expect(all.find((t) => t.amount === 5555)).toMatchObject({ categoryId: 'exp-other', note: 'Zorbing' })
    const total = (await db.accounts.toArray()).find((a) => a.name === 'Total')!
    const net = all.filter((t) => t.accountId === total.id).reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0)
    expect(total.startingBalance + net).toBe(1234567)

    const again = await applyImport(rows, categories, planAccounts(rows, await db.accounts.toArray(), 'INR'))
    expect([again.added, again.duplicates]).toEqual([0, 10])
    await undoImport(first)
    expect([await db.transactions.count(), await db.trips.count(), (await db.accounts.toArray()).length]).toEqual([0, 0, 2])
  })
  it('prefers account-currency amounts and reads a transfers sheet', () => {
    const expenses: Sheet = { sheet: 'Expenses', data: [
      ['Date and time', 'Category', 'Account', 'Amount in default currency', 'Default currency', 'Amount in account currency', 'Account currency', 'Comment'],
      ['2026-11-01', 'Food', 'Dubai', 2300, 'INR', 100, 'AED', 'Lunch'],
    ] }
    const transfers: Sheet = { sheet: 'Transfers', data: [
      ['Date and time', 'Outgoing', 'Incoming', 'Amount in outgoing currency', 'Outgoing currency', 'Amount in incoming currency', 'Incoming currency', 'Comment'],
      ['2026-11-02', 'Bank', 'Dubai', 2300, 'INR', 100, 'AED', null],
    ] }
    const { rows } = extractRows([readTable(expenses)!, readTable(transfers)!], 'dmy')
    expect(rows[0]).toMatchObject({ type: 'expense', account: 'Dubai', amount: 10000, currency: 'AED', note: 'Lunch' })
    expect(rows[1]).toMatchObject({ type: 'transfer', account: 'Bank', toAccount: 'Dubai', amount: 230000, toAmount: 10000 })
  })
  it('reads a single-sheet layout with transfer rows and an unknown date header', () => {
    const sheet: Sheet = { sheet: 'Sheet1', data: [
      ['Period', 'Accounts', 'Category', 'Subcategory', 'Note', 'Amount', 'Income/Expense', 'Description', 'Currency'],
      ['13/12/2026 20:10:00', 'Bank', 'Food', 'Swiggy', 'Dinner', 450, 'Exp.', 'with Sam', 'INR'],
      ['12/12/2026 09:00:00', 'Bank', 'Cash', null, null, 2000, 'Transfer-Out', null, 'INR'],
      ['12/12/2026 09:00:00', 'Cash', 'Bank', null, null, 2000, 'Transfer-In', null, 'INR'],
    ] }
    const { rows, transfers } = extractRows([readTable(sheet)!], 'dmy')
    expect(transfers).toBe(0)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ date: '2026-12-13', time: '20:10', type: 'expense', category: 'Food', subcategory: 'Swiggy', note: 'Dinner · with Sam' })
    expect(rows[1]).toMatchObject({ type: 'transfer', account: 'Bank', toAccount: 'Cash', amount: 200000 })
  })
  it('handles separate Expenses and Income sheets with no type column', () => {
    const sheet = (name: string): Sheet => ({ sheet: name, data: [['Date and time', 'Category', 'Amount'], ['2026-11-01 09:30', 'Food', 10]] })
    const { rows } = extractRows([readTable(sheet('Expenses'))!, readTable(sheet('Income'))!], 'dmy')
    expect(rows.map((r) => [r.type, r.time])).toEqual([['expense', '09:30'], ['income', '09:30']])
  })
})
