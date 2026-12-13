import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../data'
import type { Txn } from '../db/types'
import { dayHeading, fromKey, toKey, todayKey } from '../lib/date'
import { heatScale, monthGrid, valueOf } from '../lib/insights'
import { formatMoney } from '../lib/money'
import { TxnRow } from './TxnRow'
import { IconButton } from './ui'

/** One hue, stronger for heavier days. Text flips to stay readable on the darkest step. */
const HEAT = [0, 25, 45, 70, 100].map((percent) => ({
  background: percent ? `color-mix(in oklab, #e76624 ${percent}%, var(--surface2))` : 'var(--surface)',
  color: percent === 100 ? '#0b0b0c' : 'var(--ink)',
}))

/** Spending by day of a calendar month. Tap a day to see its entries. */
export function Calendar({ txns, onEdit, onDelete }: { txns: Txn[]; onEdit: (t: Txn) => void; onDelete: (t: Txn) => void }) {
  const data = useData()
  const { settings } = data
  const today = todayKey()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [day, setDay] = useState(today)

  const totals = new Map<string, number>()
  for (const t of txns) {
    if (t.date.startsWith(month)) totals.set(t.date, (totals.get(t.date) ?? 0) + valueOf(t, 'expense', data))
  }
  const heat = heatScale([...totals.values()])
  const money = (v: number) => formatMoney(v, settings.currency)
  const first = fromKey(`${month}-01`)
  const shortMonth = first.toLocaleDateString('en-GB', { month: 'short' })
  const shift = (by: number) => {
    const next = toKey(new Date(first.getFullYear(), first.getMonth() + by, 1)).slice(0, 7)
    setMonth(next)
    setDay(next === today.slice(0, 7) ? today : '')
  }
  const picked = txns.filter((t) => t.date === day)
  const weekdays = Array.from({ length: 7 }, (_, i) => 'SMTWTFS'[(i + settings.weekStart) % 7])

  return (
    <div className="space-y-3">
      <div className="flex items-center">
        <IconButton label="Previous month" onClick={() => shift(-1)}><ChevronLeft /></IconButton>
        <div className="flex-1 text-center">
          <h2 className="font-semibold">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
          <p className="text-xs text-muted">{money([...totals.values()].reduce((a, b) => a + b, 0))} spent</p>
        </div>
        <IconButton label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => shift(1)}><ChevronRight /></IconButton>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((w, i) => <span key={i} aria-hidden className="text-center text-xs text-muted">{w}</span>)}
        {monthGrid(month, settings.weekStart).map((date, i) => {
          if (!date) return <span key={`blank-${i}`} />
          const value = totals.get(date) ?? 0
          const future = date > today
          return (
            <button
              key={date}
              type="button"
              disabled={future}
              aria-pressed={day === date}
              aria-label={`${fromKey(date).getDate()} ${shortMonth}, ${value ? `${money(value)} spent` : 'nothing spent'}`}
              onClick={() => setDay(date)}
              style={future ? undefined : HEAT[heat(value)]}
              className={`aspect-square rounded-lg border text-sm tabular-nums ${day === date ? 'border-ink ring-2 ring-ink' : 'border-line'} ${future ? 'text-muted opacity-40' : ''}`}
            >
              {fromKey(date).getDate()}
            </button>
          )
        })}
      </div>
      <p aria-hidden className="flex items-center justify-end gap-1 text-xs text-muted">
        Less {HEAT.map((h, i) => <span key={i} className="size-3 rounded-sm border border-line" style={{ background: h.background }} />)} More
      </p>

      {day && (
        <section aria-label="Entries for the day">
          <h3 className="mb-1.5 flex justify-between text-xs font-semibold text-muted">
            <span>{dayHeading(day)}</span>
            <span className="tabular-nums">{money(totals.get(day) ?? 0)}</span>
          </h3>
          {picked.length ? (
            <ul className="space-y-1.5">
              {picked.map((t) => <TxnRow key={t.id} txn={t} onEdit={() => onEdit(t)} onDelete={() => onDelete(t)} />)}
            </ul>
          ) : (
            <p className="py-4 text-center text-sm text-muted">Nothing on this day.</p>
          )}
        </section>
      )}
    </div>
  )
}
