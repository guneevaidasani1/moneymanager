import type { Account, Budget, Category, Settings, Txn } from '../db/types'
import { toBase } from './balance'
import { periodRange, todayKey } from './date'
import { counted } from './owed'

export type Level = 'ok' | 'warn' | 'over'

export const level = (spent: number, limit: number): Level =>
  spent >= limit ? 'over' : spent * 100 >= limit * 80 ? 'warn' : 'ok'

export interface Progress {
  budget: Budget
  name: string
  spent: number
  level: Level
}

interface Context {
  budgets: Budget[]
  accountById: Map<string, Account>
  categoryById: Map<string, Category>
  settings: Settings
}

/** This month's spending against each budget. The overall budget comes first. */
export function budgetProgress(txns: Txn[], ctx: Context, today = todayKey()): Progress[] {
  const { start, end } = periodRange('month', today, ctx.settings)
  let total = 0
  const byCategory = new Map<string, number>()
  for (const t of txns) {
    if (t.type !== 'expense' || t.date < start || t.date > end) continue
    const value = toBase(counted(t), ctx.accountById.get(t.accountId))
    total += value
    byCategory.set(t.categoryId ?? '', (byCategory.get(t.categoryId ?? '') ?? 0) + value)
  }
  return ctx.budgets
    .map((budget) => {
      const spent = budget.categoryId ? (byCategory.get(budget.categoryId) ?? 0) : total
      const name = budget.categoryId ? (ctx.categoryById.get(budget.categoryId)?.name ?? 'Category') : 'Monthly'
      return { budget, name, spent, level: level(spent, budget.amount) }
    })
    .sort((a, b) => Number(!!a.budget.categoryId) - Number(!!b.budget.categoryId) || b.spent / b.budget.amount - a.spent / a.budget.amount)
}

const RANK: Record<Level, number> = { ok: 0, warn: 1, over: 2 }

/** Messages for budgets that a change pushed past 80% or 100%. */
export function crossings(before: Txn[], after: Txn[], ctx: Context, today = todayKey()): string[] {
  const was = new Map(budgetProgress(before, ctx, today).map((p) => [p.budget.id, p.level]))
  return budgetProgress(after, ctx, today)
    .filter((p) => RANK[p.level] > RANK[was.get(p.budget.id) ?? 'ok'])
    .map((p) =>
      p.level === 'over'
        ? `${p.name} budget used up`
        : `${p.name} budget ${Math.floor((p.spent / p.budget.amount) * 100)}% used`,
    )
}
