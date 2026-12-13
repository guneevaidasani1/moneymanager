import type { Recurring } from '../db/types'
import { addDays, fromKey, toKey } from './date'

export type Frequency = Recurring['frequency']

/**
 * The nth date (0 = the start) of a schedule. Always counted from the start date,
 * so "the 31st" becomes 28 Feb and then returns to 31 Mar.
 */
export function occurrence(start: string, frequency: Frequency, n: number): string {
  if (frequency === 'daily') return addDays(start, n)
  if (frequency === 'weekly') return addDays(start, n * 7)
  const d = fromKey(start)
  const month = d.getMonth() + n * (frequency === 'yearly' ? 12 : 1)
  const lastDay = new Date(d.getFullYear(), month + 1, 0).getDate()
  return toKey(new Date(d.getFullYear(), month, Math.min(d.getDate(), lastDay)))
}

const LONGEST_STEP = { daily: 1, weekly: 7, monthly: 31, yearly: 366 }

/** The first date of the schedule that is later than `after`. */
export function nextOccurrence(start: string, frequency: Frequency, after: string): string {
  const days = (fromKey(after).getTime() - fromKey(start).getTime()) / 86_400_000
  // Skip most of the way without overshooting, then step.
  let n = Math.max(0, Math.floor(days / LONGEST_STEP[frequency]) - 1)
  while (occurrence(start, frequency, n) <= after) n++
  return occurrence(start, frequency, n)
}

/** How many payments are already due, for warning about a past start date. */
export function dueCount(start: string, frequency: Frequency, today: string, cap = 1000): number {
  let n = 0
  while (n < cap && occurrence(start, frequency, n) <= today) n++
  return n
}
