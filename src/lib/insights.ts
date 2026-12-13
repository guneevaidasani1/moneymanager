/** Sums behind the charts, insights, streak and calendar. */
import type { Account, Category, Recurring, Settings, Txn } from '../db/types'
import { toBase } from './balance'
import { addDays, fromKey, periodRange, shiftAnchor, toKey, type Range } from './date'
import { counted } from './owed'
import { nextOccurrence } from './recurrence'

export interface Context {
  accountById: Map<string, Account>
  settings: Settings
}

/** Changes smaller than this aren't worth mentioning. */
const FLOOR = 500 * 100
/** A payment this many times your typical one (rent, flights) won't keep happening. */
const ONE_OFF = 10
/** A month-end guess is meaningless in the first few days. */
const MIN_DAYS_TO_PROJECT = 6

export const valueOf = (t: Txn, kind: 'expense' | 'income', ctx: Pick<Context, 'accountById'>) =>
  t.type === kind ? toBase(counted(t), ctx.accountById.get(t.accountId)) : 0

const within = (t: Txn, r: Range) => t.date >= r.start && t.date <= r.end
const days = (from: string, to: string) => Math.round((fromKey(to).getTime() - fromKey(from).getTime()) / 86_400_000) + 1

export interface Bucket extends Range {
  label: string
  income: number
  expense: number
}

/** The last `n` months, oldest first, following your month start day. */
export function monthBuckets(txns: Txn[], n: number, ctx: Context, today: string, categoryId?: string): Bucket[] {
  const buckets: Bucket[] = []
  let anchor = today
  for (let i = 0; i < n; i++) {
    const range = periodRange('month', anchor, ctx.settings)
    const label = fromKey(range.start).toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)
    buckets.unshift({ ...range, label, income: 0, expense: 0 })
    anchor = shiftAnchor('month', anchor, -1, ctx.settings)
  }
  for (const t of txns) {
    if (categoryId && t.categoryId !== categoryId) continue
    const bucket = buckets.find((b) => within(t, b))
    if (!bucket) continue
    bucket.income += valueOf(t, 'income', ctx)
    bucket.expense += valueOf(t, 'expense', ctx)
  }
  return buckets
}

/** This month so far against the same number of days of last month. */
export function compare(txns: Txn[], ctx: Context, today: string) {
  const month = periodRange('month', today, ctx.settings)
  const elapsed = days(month.start, today)
  const last = periodRange('month', addDays(month.start, -1), ctx.settings)
  const sameDay = addDays(last.start, elapsed - 1)
  const current: Range = { start: month.start, end: today }
  const previous: Range = { start: last.start, end: sameDay < last.end ? sameDay : last.end }
  const map = new Map<string, { categoryId: string; now: number; before: number }>()
  let now = 0
  let before = 0
  for (const t of txns) {
    const isNow = within(t, current)
    if (!isNow && !within(t, previous)) continue
    const value = valueOf(t, 'expense', ctx)
    if (!value) continue
    const row = map.get(t.categoryId ?? '') ?? { categoryId: t.categoryId ?? '', now: 0, before: 0 }
    row[isNow ? 'now' : 'before'] += value
    if (isNow) now += value
    else before += value
    map.set(row.categoryId, row)
  }
  const rows = [...map.values()].sort((a, b) => Math.max(b.now, b.before) - Math.max(a.now, a.before))
  return { current, previous, elapsed, rows, now, before }
}

export interface Insights {
  /** The category that moved most, in percent. */
  change: { categoryId: string; percent: number } | null
  spent: number
  dailyAverage: number
  projected: number | null
  biggest: Txn | null
  biggestValue: number
  topMerchant: { name: string; total: number } | null
}

export function insights(txns: Txn[], recurring: Recurring[], ctx: Context, today: string): Insights {
  const month = periodRange('month', today, ctx.settings)
  const elapsed = days(month.start, today)
  let spent = 0
  let regular = 0
  const everyday: number[] = []
  let biggest: Txn | null = null
  let biggestValue = 0
  const merchants = new Map<string, { name: string; total: number }>()
  for (const t of txns) {
    if (!within(t, { start: month.start, end: today })) continue
    const value = valueOf(t, 'expense', ctx)
    if (!value) continue
    spent += value
    if (t.recurringId) regular += value
    else everyday.push(value)
    // Rent would win every month, so regular payments don't count here.
    if (!t.recurringId && value > biggestValue) [biggest, biggestValue] = [t, value]
    if (t.merchant) {
      const key = t.merchant.toLowerCase()
      const row = merchants.get(key) ?? { name: t.merchant, total: 0 }
      row.total += value
      merchants.set(key, row)
    }
  }

  everyday.sort((a, b) => a - b)
  const typical = everyday[Math.floor((everyday.length - 1) / 2)] ?? 0
  if (everyday.length >= 5) {
    for (const value of everyday) if (value > typical * ONE_OFF) regular += value
  }

  // Regular and one-off payments are added on rather than averaged.
  let stillDue = 0
  for (const r of recurring) {
    if (r.template.type !== 'expense') continue
    let due = r.nextDue
    for (let i = 0; due <= month.end && i < 100; i++) {
      if (due >= month.start) stillDue += toBase(r.template.amount, ctx.accountById.get(r.template.accountId))
      due = nextOccurrence(r.startDate, r.frequency, due)
    }
  }

  const moves = compare(txns, ctx, today).rows
    .filter((r) => r.now >= FLOOR && r.before >= FLOOR && Math.abs(r.now - r.before) / r.before >= 0.05)
    .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))

  return {
    change: moves[0] ? { categoryId: moves[0].categoryId, percent: Math.round(((moves[0].now - moves[0].before) / moves[0].before) * 100) } : null,
    spent,
    dailyAverage: Math.round(spent / elapsed),
    projected: elapsed >= MIN_DAYS_TO_PROJECT && spent
      ? Math.round(((spent - regular) / elapsed) * days(month.start, month.end) + regular + stillDue)
      : null,
    biggest,
    biggestValue,
    topMerchant: [...merchants.values()].sort((a, b) => b.total - a.total)[0] ?? null,
  }
}

/**
 * Days in a row, up to today, with nothing spent outside essential categories.
 * Automatic payments don't break it. null before you've logged anything.
 */
export function streak(txns: Txn[], categoryById: Map<string, Category>, today: string): number | null {
  let first = ''
  const spentOn = new Set<string>()
  for (const t of txns) {
    if (t.date > today) continue
    if (!first || t.date < first) first = t.date
    if (t.type === 'expense' && counted(t) > 0 && !t.recurringId && !categoryById.get(t.categoryId ?? '')?.essential) spentOn.add(t.date)
  }
  if (!first) return null
  let n = 0
  for (let day = today; day >= first && !spentOn.has(day); day = addDays(day, -1)) n++
  return n
}

/** A calendar month as cells, with leading nulls so the 1st lands on its weekday. `month` is YYYY-MM. */
export function monthGrid(month: string, weekStart: 0 | 1): (string | null)[] {
  const [y, m] = month.split('-').map(Number)
  const blanks = (new Date(y, m - 1, 1).getDay() - weekStart + 7) % 7
  const length = new Date(y, m, 0).getDate()
  return [...Array<null>(blanks).fill(null), ...Array.from({ length }, (_, i) => toKey(new Date(y, m - 1, i + 1)))]
}

/** Returns a function giving 0 (nothing) to 4 (your heaviest days) for a day's total. */
export function heatScale(values: number[]): (value: number) => number {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b)
  const cuts = [0.25, 0.5, 0.75].map((q) => sorted[Math.floor(q * (sorted.length - 1))])
  return (v) => (v > 0 ? 1 + cuts.filter((c) => v > c).length : 0)
}
