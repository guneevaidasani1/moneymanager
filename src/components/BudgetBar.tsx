import type { Level } from '../lib/budget'
import { formatMoney } from '../lib/money'

const BAR: Record<Level, string> = { ok: 'bg-ok', warn: 'bg-warn', over: 'bg-danger' }
const TEXT: Record<Level, string> = { ok: 'text-muted', warn: 'text-warn font-semibold', over: 'text-danger font-semibold' }

/** Colour is always paired with words, so it isn't the only signal. */
export function BudgetBar({ name, spent, limit, level, currency }: {
  name: string
  spent: number
  limit: number
  level: Level
  currency: string
}) {
  const percent = Math.floor((spent / limit) * 100)
  const status = spent > limit
    ? `${formatMoney(spent - limit, currency)} over`
    : spent === limit ? 'All used' : `${formatMoney(limit - spent, currency)} left`
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-semibold">{name}</span>
        <span className={`shrink-0 tabular-nums ${TEXT[level]}`}>{level === 'warn' ? `${percent}% · ` : ''}{status}</span>
      </div>
      <div role="progressbar" aria-label={`${name} budget`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)} className="mt-1 h-2 overflow-hidden rounded-full bg-surface2">
        <div className={`h-full rounded-full transition-[width] ${BAR[level]}`} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <p className="mt-0.5 text-xs text-muted tabular-nums">{formatMoney(spent, currency)} of {formatMoney(limit, currency)}</p>
    </div>
  )
}
