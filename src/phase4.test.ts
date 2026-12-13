import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db/db'
import { loadDemo, wipeAll } from './db/repo'
import type { Recurring, Settings, Txn } from './db/types'
import { balances } from './lib/balance'
import { breakdown, topMerchants } from './lib/breakdown'
import { budgetProgress } from './lib/budget'
import { compare, heatScale, insights, monthBuckets, monthGrid, streak } from './lib/insights'
import { people } from './lib/owed'

let n = 0
const txn = (over: Partial<Txn>): Txn => ({
  id: `t${n++}`, type: 'expense', amount: 100000, accountId: 'acc-cash', categoryId: 'exp-food', date: '2026-12-10', time: '10:00', createdAt: n, ...over,
})

async function context(over: Partial<Settings> = {}) {
  const accounts = await db.accounts.toArray()
  const categories = await db.categories.toArray()
  return {
    accounts,
    accountById: new Map(accounts.map((a) => [a.id, a])),
    categoryById: new Map(categories.map((c) => [c.id, c])),
    settings: { ...(await db.settings.get('app'))!, ...over },
  }
}

beforeEach(wipeAll)

describe('money owed', () => {
  it('counts only your part as spending, and only real money against the account', async () => {
    const ctx = await context()
    const paidForSam = txn({ amount: 240000, merchant: 'Toit', owed: { person: 'Sam', direction: 'for_them', amount: 120000 } })
    const priyaPaid = txn({ amount: 45000, owed: { person: 'Priya', direction: 'for_me', amount: 45000 } })
    const samPaid = txn({ type: 'income', amount: 50000, categoryId: undefined, settles: 'sam' })
    const list = [paidForSam, priyaPaid, samPaid]

    expect(balances(ctx.accounts, list).get('acc-cash')).toBe(-240000 + 50000)
    expect(breakdown(list, ctx.accountById, ctx.categoryById).total).toBe(120000 + 45000)
    expect(breakdown([samPaid], ctx.accountById, ctx.categoryById).rows).toEqual([])
    expect(topMerchants(list, ctx.accountById)[0].total).toBe(120000)
    const budgets = [{ id: 'b', amount: 1000000 }]
    expect(budgetProgress(list, { ...ctx, budgets }, '2026-12-13')[0].spent).toBe(165000)
    expect(monthBuckets(list, 1, ctx, '2026-12-13')[0]).toMatchObject({ income: 0, expense: 165000 })
    expect(people(list, ctx.accountById).map((p) => [p.name.toLowerCase(), p.balance])).toEqual([['sam', 70000], ['priya', -45000]])

    // Paying Priya back clears the debt without changing what you spent.
    const paidBack = txn({ amount: 45000, categoryId: undefined, settles: 'Priya' })
    expect(people([...list, paidBack], ctx.accountById).find((p) => p.name === 'Priya')?.balance).toBe(0)
    expect(breakdown([...list, paidBack], ctx.accountById, ctx.categoryById).total).toBe(165000)
  })
})

describe('a friend paying the bill', () => {
  it('records your share as spending without touching your account', async () => {
    const ctx = await context()
    const list = [txn({ amount: 50000, owed: { person: 'Sam', direction: 'for_me', amount: 50000 } })]
    expect(breakdown(list, ctx.accountById, ctx.categoryById).total).toBe(50000)
    expect(balances(ctx.accounts, list).get('acc-cash')).toBe(0)
    expect(people(list, ctx.accountById)[0].balance).toBe(-50000)
  })
})

describe('charts and insights', () => {
  it('buckets months by your start day', async () => {
    const ctx = await context({ monthStartDay: 25 })
    const buckets = monthBuckets([txn({ date: '2026-12-24' }), txn({ date: '2026-12-25' }), txn({ date: '2026-12-31' })], 2, ctx, '2026-12-31')
    expect(buckets.map((b) => [b.start, b.label, b.expense])).toEqual([['2026-11-25', 'Nov', 100000], ['2026-12-25', 'Dec', 200000]])
  })

  it('compares the same number of days, ignores small sums, and projects around regular payments', async () => {
    const ctx = await context()
    const list = [
      txn({ date: '2026-11-05', amount: 100000 }),
      txn({ date: '2026-11-25', amount: 900000 }),
      txn({ date: '2026-12-02', amount: 118000 }),
      txn({ date: '2026-12-03', amount: 40000, categoryId: 'exp-fun' }),
      txn({ date: '2026-11-03', amount: 1000, categoryId: 'exp-fun' }),
      txn({ date: '2026-12-01', amount: 2200000, categoryId: 'exp-bills', recurringId: 'rent' }),
    ]
    expect(compare(list, ctx, '2026-12-10').previous).toEqual({ start: '2026-11-01', end: '2026-11-10' })
    const netflix: Recurring = {
      id: 'n', name: 'Netflix', frequency: 'monthly', startDate: '2026-12-20', nextDue: '2026-12-20', autoCreate: true,
      template: { type: 'expense', amount: 64900, accountId: 'acc-cash' },
    }
    const found = insights(list, [netflix], ctx, '2026-12-10')
    expect(found.change).toEqual({ categoryId: 'exp-food', percent: 18 })
    expect(found.spent).toBe(2358000)
    expect(found.dailyAverage).toBe(235800)
    expect(found.projected).toBe(Math.round((158000 / 10) * 31 + 2200000 + 64900))
    expect(insights(list, [], ctx, '2026-12-03').projected).toBeNull()
  })

  it('does not stretch a one-off big payment across the month', async () => {
    const ctx = await context()
    const small = [2, 3, 4, 5, 6].map((d) => txn({ date: `2026-12-0${d}`, amount: 30000 }))
    const found = insights([...small, txn({ date: '2026-12-01', amount: 2200000 })], [], ctx, '2026-12-10')
    expect(found.projected).toBe(150000 / 10 * 31 + 2200000)
  })

  it('counts the streak past essentials and automatic payments, back to your first entry', async () => {
    const { categoryById } = await context()
    const first = txn({ date: '2026-12-08' })
    expect(streak([], categoryById, '2026-12-13')).toBeNull()
    expect(streak([first], categoryById, '2026-12-13')).toBe(5)
    const harmless = [txn({ date: '2026-12-12', categoryId: 'exp-groceries' }), txn({ date: '2026-12-11', categoryId: 'exp-subs', recurringId: 'r' })]
    expect(streak([first, ...harmless], categoryById, '2026-12-13')).toBe(5)
    expect(streak([first, txn({ date: '2026-12-13' })], categoryById, '2026-12-13')).toBe(0)
    expect(streak([txn({ date: '2026-12-11', categoryId: 'exp-groceries' })], categoryById, '2026-12-13')).toBe(3)
  })

  it('lays out calendar months and shades heavier days darker', () => {
    // December 2026 starts on a Tuesday.
    expect(monthGrid('2026-12', 1).indexOf('2026-12-01')).toBe(1)
    expect(monthGrid('2026-12', 0).indexOf('2026-12-01')).toBe(2)
    expect(monthGrid('2026-02', 1).filter(Boolean)).toHaveLength(28)
    const heat = heatScale([0, 100, 200, 300, 400, 500])
    expect([0, 100, 300, 400, 500].map(heat)).toEqual([0, 1, 2, 3, 4])
    expect(heatScale([])(0)).toBe(0)
  })

  it('has demo data that shows a streak and debts', async () => {
    await loadDemo()
    const ctx = await context()
    const list = await db.transactions.toArray()
    const today = list.map((t) => t.date).sort().at(-1)!
    expect(streak(list, ctx.categoryById, today)).toBeGreaterThan(0)
    expect(people(list, ctx.accountById).map((p) => p.name).sort()).toEqual(['Priya', 'Sam'])
  })
})
