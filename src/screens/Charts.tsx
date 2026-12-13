import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { tone } from '../components/CategoryIcon'
import { BackButton, Label, Segmented } from '../components/ui'
import { useData } from '../data'
import { periodLabel, todayKey } from '../lib/date'
import { compare, monthBuckets, type Bucket } from '../lib/insights'
import { amountsHidden, formatMoney } from '../lib/money'

const INCOME = '#00a888'
const EXPENSE = '#e76624'

/** Labels for an axis topping out at `top`, all in one unit: 0.5L, 1L rather than 50K, 1L. */
function axisFormat(top: number, currency: string) {
  const steps: [number, string][] = currency === 'INR' ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  const [size, unit] = steps.find(([n]) => top / 100 >= n) ?? [1, '']
  return (minor: number) => (amountsHidden() ? '•' : minor ? `${+(minor / 100 / size).toFixed(2)}${unit}` : '0')
}

/** Up to five evenly spaced round numbers covering `max`. */
function roundTicks(max: number) {
  const rough = Math.max(max, 100_00) / 4
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].find((m) => m * unit >= rough)! * unit
  return Array.from({ length: Math.ceil(Math.max(max, 100_00) / step) + 1 }, (_, i) => i * step)
}

function Bars({ buckets, series }: { buckets: Bucket[]; series: { key: 'income' | 'expense'; name: string; color: string }[] }) {
  const { settings } = useData()
  const money = (v: number) => formatMoney(v, settings.currency)
  const title = (b: Bucket) => periodLabel('month', b, settings)
  const ticks = roundTicks(Math.max(...buckets.flatMap((b) => series.map((s) => b[s.key]))))
  return (
    <>
      {series.length > 1 && (
        <ul className="flex gap-4 text-sm">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-sm" style={{ background: tone(s.color) }} /> {s.name}
            </li>
          ))}
        </ul>
      )}
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={buckets} barGap={2} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ fill: 'var(--muted)', fontSize: 11 }} interval={0} />
            <YAxis width={40} ticks={ticks} domain={[0, ticks.at(-1)!]} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={axisFormat(ticks.at(-1)!, settings.currency)} />
            <Tooltip
              cursor={{ fill: 'var(--surface2)' }}
              content={({ active, payload }) => {
                const bucket = payload?.[0]?.payload as Bucket | undefined
                if (!active || !bucket) return null
                return (
                  <div role="tooltip" className="rounded-xl border border-line bg-surface2 px-3 py-2 text-sm shadow-xl">
                    {series.map((s) => (
                      <p key={s.key} className="flex items-center gap-2">
                        <span aria-hidden className="h-0.5 w-3" style={{ background: tone(s.color) }} />
                        <b className="tabular-nums">{money(bucket[s.key])}</b>
                        <span className="text-muted">{s.name}</span>
                      </p>
                    ))}
                    <p className="text-xs text-muted">{title(bucket)}</p>
                  </div>
                )
              }}
            />
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={tone(s.color)} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary className="flex min-h-11 items-center text-sm font-semibold text-accent">Show the numbers</summary>
        <table className="w-full text-sm tabular-nums">
          <thead className="text-xs text-muted">
            <tr><th className="py-1 text-left font-medium">Month</th>{series.map((s) => <th key={s.key} className="text-right font-medium">{s.name}</th>)}</tr>
          </thead>
          <tbody>
            {[...buckets].reverse().map((b) => (
              <tr key={b.start} className="border-t border-line">
                <td className="py-1.5">{title(b)}</td>
                {series.map((s) => <td key={s.key} className="text-right">{money(b[s.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}

export function Charts({ onBack }: { onBack: () => void }) {
  const data = useData()
  const { txns, categories, categoryById, settings } = data
  const [months, setMonths] = useState<6 | 12>(6)
  const [chosen, setChosen] = useState('')
  const today = todayKey()
  const money = (v: number) => formatMoney(v, settings.currency)

  const comparison = compare(txns, data, today)
  const spendable = categories.filter((c) => c.kind === 'expense' && !c.parentId)
  // Start on whatever you're spending most on.
  const categoryId = chosen || comparison.rows.find((r) => categoryById.has(r.categoryId))?.categoryId || spendable[0]?.id || ''
  const category = categoryById.get(categoryId)
  const biggest = Math.max(1, ...comparison.rows.flatMap((r) => [r.now, r.before]))

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="font-display text-4xl"><em className="text-accent">Charts</em></h1>
      </div>
      <Segmented label="How far back" value={months} onChange={setMonths} options={[{ value: 6, label: '6 months' }, { value: 12, label: '12 months' }]} />

      <section aria-label="Income and expenses by month" className="space-y-2 rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Income vs expenses</h2>
        <Bars buckets={monthBuckets(txns, months, data, today)} series={[{ key: 'income', name: 'Income', color: INCOME }, { key: 'expense', name: 'Expenses', color: EXPENSE }]} />
      </section>

      <section aria-label="One category over time" className="space-y-2 rounded-3xl border border-line bg-surface p-4">
        <Label text="Category over time">
          <select className="field" value={categoryId} onChange={(e) => setChosen(e.target.value)}>
            {spendable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Label>
        <Bars buckets={monthBuckets(txns, months, data, today, categoryId)} series={[{ key: 'expense', name: category?.name ?? 'Spending', color: category?.color ?? EXPENSE }]} />
      </section>

      <section aria-label="Compared with last month" className="space-y-3 rounded-3xl border border-line bg-surface p-4">
        <div>
          <h2 className="font-semibold">Compared with last month</h2>
          <p className="text-xs text-muted">First {comparison.elapsed} {comparison.elapsed === 1 ? 'day' : 'days'} of each. {money(comparison.now)} now, {money(comparison.before)} then.</p>
        </div>
        {!comparison.rows.length && <p className="text-sm text-muted">Nothing to compare yet.</p>}
        <ul className="space-y-3">
          {comparison.rows.map((r) => {
            const c = categoryById.get(r.categoryId)
            const diff = r.now - r.before
            return (
              <li key={r.categoryId}>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-semibold">{c?.name ?? 'Uncategorised'}</span>
                  <span className={`shrink-0 tabular-nums ${diff > 0 ? 'text-warn' : diff < 0 ? 'text-ok' : 'text-muted'}`}>
                    {diff > 0 ? `▲ ${money(diff)} more` : diff < 0 ? `▼ ${money(-diff)} less` : 'Same'}
                  </span>
                </div>
                {[{ label: 'Now', value: r.now, color: tone(c?.color ?? EXPENSE) }, { label: 'Then', value: r.before, color: 'var(--muted)' }].map((bar) => (
                  <div key={bar.label} className="mt-1 flex items-center gap-2 text-xs text-muted">
                    <span className="w-7">{bar.label}</span>
                    <span className="h-2 flex-1">
                      {bar.value > 0 && <span className="block h-full rounded-r" style={{ width: `${Math.max(1, (bar.value / biggest) * 100)}%`, background: bar.color }} />}
                    </span>
                    <span className="w-20 text-right tabular-nums">{money(bar.value)}</span>
                  </div>
                ))}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
