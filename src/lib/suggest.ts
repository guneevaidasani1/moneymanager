import type { Category, Kind, Txn } from '../db/types'

export interface Pick {
  categoryId: string
  subcategoryId?: string
}

/** The `n` most-used categories, padded with the default order. */
export function mostUsed(txns: Txn[], categories: Category[], kind: Kind, n = 6): Pick[] {
  const counts = new Map<string, number>()
  for (const t of txns) {
    if (t.type === kind && t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1)
  }
  return categories
    .filter((c) => c.kind === kind && !c.parentId && !c.hidden)
    .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.order - b.order)
    .slice(0, n)
    .map((c) => ({ categoryId: c.id }))
}

export interface MerchantHit extends Pick {
  name: string
  count: number
}

/** Merchants from history, each with the category it was last used with. */
export function merchantIndex(txns: Txn[], kind: Kind): Map<string, MerchantHit> {
  const map = new Map<string, MerchantHit>()
  const ordered = txns
    .filter((t) => t.type === kind && t.merchant && t.categoryId)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`) || a.createdAt - b.createdAt)
  for (const t of ordered) {
    const key = t.merchant!.toLowerCase()
    map.set(key, {
      name: t.merchant!,
      categoryId: t.categoryId!,
      subcategoryId: t.subcategoryId,
      count: (map.get(key)?.count ?? 0) + 1,
    })
  }
  return map
}

export function matchMerchants(index: Map<string, MerchantHit>, query: string, limit = 5): MerchantHit[] {
  const q = query.trim().toLowerCase()
  const rank = (m: MerchantHit) => (m.name.toLowerCase().startsWith(q) ? 0 : 1)
  return [...index.values()]
    .filter((m) => m.name.toLowerCase().includes(q) && m.name.toLowerCase() !== q)
    .sort((a, b) => rank(a) - rank(b) || b.count - a.count)
    .slice(0, limit)
}
