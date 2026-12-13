import { Flame } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../data'
import { todayKey } from '../lib/date'
import { insights, streak } from '../lib/insights'
import { formatMoney } from '../lib/money'
import type { Page } from '../screens/More'

/** One headline and the streak; the rest is a tap away, to keep Home calm. */
export function InsightsCard({ onOpen }: { onOpen: (page: Page) => void }) {
  const data = useData()
  const { txns, recurring, categoryById, settings } = data
  const [more, setMore] = useState(false)
  const today = todayKey()
  const days = streak(txns, categoryById, today)
  if (days === null) return null

  const found = insights(txns, recurring, data, today)
  const money = (v: number) => formatMoney(v, settings.currency)
  /** Averages and forecasts are rough, so whole units only. */
  const about = (v: number) => money(Math.round(v / 100) * 100)
  const change = found.change && categoryById.get(found.change.categoryId)
  const average = found.spent ? `${about(found.dailyAverage)} a day so far this month` : 'Nothing spent yet this month'
  const biggest = found.biggest
  const lines = [
    change ? `${Math.abs(found.change!.percent)}% ${found.change!.percent > 0 ? 'more' : 'less'} on ${change.name} than this time last month` : average,
    ...(change ? [average] : []),
    ...(found.projected ? [`On track for about ${about(found.projected)} by month end`] : []),
    ...(biggest ? [`Biggest expense: ${money(found.biggestValue)} · ${biggest.note || biggest.merchant || categoryById.get(biggest.categoryId ?? '')?.name}`] : []),
    ...(found.topMerchant ? [`Top merchant: ${found.topMerchant.name} · ${money(found.topMerchant.total)}`] : []),
  ]

  return (
    <section aria-label="Insights" className="rounded-3xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <p className="eyebrow">Insights</p>
        <p className="flex items-center gap-1 text-sm font-semibold">
          <Flame size={16} className={days ? 'text-warn' : 'text-muted'} />
          {days ? `${days}-day no-spend streak` : 'Streak reset today'}
        </p>
      </div>
      <ul className="mt-2 space-y-1.5 text-[15px]">
        {(more ? lines : lines.slice(0, 1)).map((line) => <li key={line}>{line}</li>)}
      </ul>
      {more && <p className="mt-2 text-xs text-muted">A streak day has nothing spent outside essential categories. Choose those under Categories.</p>}
      <div className="-mb-2 flex justify-between text-sm font-semibold text-accent">
        <button type="button" aria-expanded={more} className="min-h-11 pr-4" onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button>
        <button type="button" className="min-h-11 pl-4" onClick={() => onOpen('charts')}>See charts</button>
      </div>
    </section>
  )
}
