import type { Account, Txn } from '../db/types'
import { moved } from './owed'

/** Balance of each account, in that account's own currency. */
export function balances(accounts: Account[], txns: Txn[]): Map<string, number> {
  const map = new Map(accounts.map((a) => [a.id, a.startingBalance]))
  const bump = (id: string | undefined, by: number) => {
    if (id && map.has(id)) map.set(id, map.get(id)! + by)
  }
  for (const t of txns) {
    bump(t.accountId, t.type === 'income' ? moved(t) : -moved(t))
    if (t.type === 'transfer') bump(t.toAccountId, t.toAmount ?? t.amount)
  }
  return map
}

export const toBase = (minor: number, account: Account | undefined) => Math.round(minor * (account?.rateToBase ?? 1))

export function totalInBase(accounts: Account[], byId: Map<string, number>): number {
  return accounts.reduce((sum, a) => sum + toBase(byId.get(a.id) ?? 0, a), 0)
}
