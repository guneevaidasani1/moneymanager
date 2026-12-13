import type { Account, Category, Txn } from '../db/types'
import { toBase } from './balance'
import { counted } from './owed'

export interface Share {
  id: string
  total: number
  /** 0–1 of the period total. */
  share: number
}

export interface CategoryShare extends Share {
  txns: Txn[]
  /** Only filled when some entries have a subcategory. `id` is '' for the rest. */
  subs: Share[]
}

/** Totals per top-level category in the default currency, largest first. */
export function breakdown(txns: Txn[], accountById: Map<string, Account>, categoryById: Map<string, Category>) {
  const groups = new Map<string, { total: number; txns: Txn[]; subs: Map<string, number> }>()
  let total = 0
  for (const t of txns) {
    const value = toBase(counted(t), accountById.get(t.accountId))
    // Settling up, or paying wholly for someone else, isn't yours.
    if (!value) continue
    const id = categoryById.has(t.categoryId ?? '') ? t.categoryId! : ''
    const group = groups.get(id) ?? { total: 0, txns: [], subs: new Map<string, number>() }
    const sub = categoryById.has(t.subcategoryId ?? '') ? t.subcategoryId! : ''
    group.total += value
    group.txns.push(t)
    group.subs.set(sub, (group.subs.get(sub) ?? 0) + value)
    groups.set(id, group)
    total += value
  }
  const share = (v: number) => (total ? v / total : 0)
  const rows: CategoryShare[] = [...groups]
    .map(([id, g]) => ({
      id,
      total: g.total,
      share: share(g.total),
      txns: g.txns,
      subs: [...g.subs.keys()].some(Boolean)
        ? [...g.subs].map(([subId, v]) => ({ id: subId, total: v, share: v / g.total })).sort((a, b) => b.total - a.total)
        : [],
    }))
    .sort((a, b) => b.total - a.total)
  return { total, rows }
}

export const formatShare = (share: number) => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`)

export interface MerchantShare {
  name: string
  total: number
  txns: Txn[]
}

/** Biggest merchants first, ignoring capitals. `txns` must be newest first. */
export function topMerchants(txns: Txn[], accountById: Map<string, Account>, limit = 10): MerchantShare[] {
  const map = new Map<string, MerchantShare>()
  for (const t of txns) {
    if (!t.merchant || !counted(t)) continue
    const key = t.merchant.toLowerCase()
    const row = map.get(key) ?? { name: t.merchant, total: 0, txns: [] }
    row.total += toBase(counted(t), accountById.get(t.accountId))
    row.txns.push(t)
    map.set(key, row)
  }
  return [...map.values()].sort((a, b) => b.total - a.total).slice(0, limit)
}

