import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react'
import { useData } from '../data'
import { periodLabel, periodRange, shiftAnchor, todayKey, type PeriodKind, type Range } from '../lib/date'
import { IconButton, Segmented } from './ui'

export interface Period {
  kind: PeriodKind
  anchor: string
  custom: Range
}

export const initialPeriod = (): Period => ({ kind: 'month', anchor: todayKey(), custom: { start: todayKey(), end: todayKey() } })

export function PeriodBar({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  const { settings } = useData()
  const { kind, anchor, custom } = period
  const range = periodRange(kind, anchor, settings, custom)
  const steps = kind !== 'all' && kind !== 'custom'

  return (
    <div>
      <Segmented
        label="Period"
        quiet
        value={kind}
        onChange={(k) => onChange({ ...period, kind: k })}
        options={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
          { value: 'year', label: 'Year' },
          { value: 'all', label: 'All' },
          { value: 'custom', label: 'Custom' },
        ]}
      />
      {steps && (
        <div className="mt-1 flex items-center">
          <IconButton label="Previous period" onClick={() => onChange({ ...period, anchor: shiftAnchor(kind, anchor, -1, settings) })}>
            <ChevronLeft />
          </IconButton>
          <span className="flex-1 text-center font-medium">{periodLabel(kind, range, settings)}</span>
          <IconButton label="Jump to today" onClick={() => onChange({ ...period, anchor: todayKey() })}>
            <CalendarCheck size={20} />
          </IconButton>
          <IconButton label="Next period" onClick={() => onChange({ ...period, anchor: shiftAnchor(kind, anchor, 1, settings) })}>
            <ChevronRight />
          </IconButton>
        </div>
      )}
      {kind === 'custom' && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input type="date" aria-label="From date" className="field" value={custom.start} onChange={(e) => e.target.value && onChange({ ...period, custom: { ...custom, start: e.target.value } })} />
          <input type="date" aria-label="To date" className="field" value={custom.end} onChange={(e) => e.target.value && onChange({ ...period, custom: { ...custom, end: e.target.value } })} />
        </div>
      )}
    </div>
  )
}
