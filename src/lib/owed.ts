/** One rule for money owed, used by every total. */
import type { Account, Txn } from '../db/types'
import { toBase } from './balance'

/**
 * How much of an entry is your own spending or income.
 * Paying for someone isn't your spending; settling up is neither.
 */
export const counted = (t: Txn) =>
  t.settles ? 0 : t.owed?.direction === 'for_them' ? t.amount - t.owed.amount : t.amount

/** How much actually left (or reached) your account. If someone paid for you, their part didn't. */
export const moved = (t: Txn) => (t.owed?.direction === 'for_me' ? t.amount - t.owed.amount : t.amount)

export interface Person {
  name: string
  /** In the default currency. Positive: they owe you. */
  balance: number
  /** Newest first. */
  txns: Txn[]
}

/** Rounding leftovers smaller than this count as settled. */
const SETTLED = 50

export function people(txns: Txn[], accountById: Map<string, Account>): Person[] {
  const map = new Map<string, Person>()
  const newest = [...txns].sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.createdAt - a.createdAt)
  for (const t of newest) {
    const name = (t.settles ?? t.owed?.person)?.trim()
    if (!name) continue
    const person = map.get(name.toLowerCase()) ?? { name, balance: 0, txns: [] }
    // Money you put in raises what they owe you; money they put in lowers it.
    const delta = t.settles
      ? (t.type === 'expense' ? t.amount : -t.amount)
      : (t.owed!.direction === 'for_them' ? t.owed!.amount : -t.owed!.amount)
    person.balance += toBase(delta, accountById.get(t.accountId))
    person.txns.push(t)
    map.set(name.toLowerCase(), person)
  }
  return [...map.values()]
    .map((p) => (Math.abs(p.balance) < SETTLED ? { ...p, balance: 0 } : p))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
}
