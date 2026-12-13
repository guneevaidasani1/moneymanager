import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useMemo } from 'react'
import { db } from './db/db'
import type { Account, Budget, Category, Recurring, Settings, Template, Trip, Txn } from './db/types'

export interface Data {
  accounts: Account[]
  categories: Category[]
  txns: Txn[]
  trips: Trip[]
  templates: Template[]
  budgets: Budget[]
  recurring: Recurring[]
  settings: Settings
  accountById: Map<string, Account>
  categoryById: Map<string, Category>
  tripById: Map<string, Trip>
}

/** Live view of the database; null until the first load finishes. */
export function useLoadData(): Data | null {
  const raw = useLiveQuery(async () => {
    const [accounts, categories, txns, trips, templates, budgets, recurring, settings] = await Promise.all([
      db.accounts.orderBy('order').toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.trips.toArray(),
      db.templates.toArray(),
      db.budgets.toArray(),
      db.recurring.toArray(),
      db.settings.get('app'),
    ])
    return settings ? { accounts, categories, txns, trips, templates, budgets, recurring, settings } : null
  })

  return useMemo(() => {
    if (!raw) return null
    return {
      ...raw,
      categories: [...raw.categories].sort((a, b) => a.order - b.order),
      accountById: new Map(raw.accounts.map((a) => [a.id, a])),
      categoryById: new Map(raw.categories.map((c) => [c.id, c])),
      tripById: new Map(raw.trips.map((t) => [t.id, t])),
    }
  }, [raw])
}

export const DataContext = createContext<Data | null>(null)

export function useData(): Data {
  const data = useContext(DataContext)
  if (!data) throw new Error('DataContext is missing')
  return data
}
