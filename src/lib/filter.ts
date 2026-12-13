import type { Account, Category, Trip, Txn, TxnType } from '../db/types'
import { toBase } from './balance'
import type { Range } from './date'
import { formatMoney } from './money'

export interface Filters {
  type: TxnType | 'all'
  accountId: string
  categoryId: string
  tripId: string
  /** Minor units in the default currency. */
  min: number | null
  max: number | null
  query: string
}

export const noFilters: Filters = { type: 'all', accountId: '', categoryId: '', tripId: '', min: null, max: null, query: '' }

interface Lookups {
  accountById: Map<string, Account>
  categoryById: Map<string, Category>
  tripById: Map<string, Trip>
}

/** Newest first. A search looks across all time, ignoring the period. */
export function filterTxns(txns: Txn[], f: Filters, range: Range, maps: Lookups): Txn[] {
  const words = f.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const name = (id?: string) => maps.categoryById.get(id ?? '')?.name
  return txns
    .filter((t) => {
      if (!words.length && (t.date < range.start || t.date > range.end)) return false
      if (f.type !== 'all' && t.type !== f.type) return false
      if (f.accountId && t.accountId !== f.accountId && t.toAccountId !== f.accountId) return false
      if (f.categoryId && t.categoryId !== f.categoryId && t.subcategoryId !== f.categoryId) return false
      if (f.tripId && t.tripId !== f.tripId) return false
      const account = maps.accountById.get(t.accountId)
      const value = toBase(t.amount, account)
      if (f.min !== null && value < f.min) return false
      if (f.max !== null && value > f.max) return false
      if (!words.length) return true
      const haystack = [
        t.note,
        t.merchant,
        t.owed?.person,
        t.settles,
        name(t.categoryId),
        name(t.subcategoryId),
        maps.tripById.get(t.tripId ?? '')?.name,
        account?.name,
        maps.accountById.get(t.toAccountId ?? '')?.name,
        String(t.amount / 100),
        formatMoney(t.amount, account?.currency, true),
      ]
        .join(' ')
        .toLowerCase()
      return words.every((w) => haystack.includes(w))
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.createdAt - a.createdAt)
}
