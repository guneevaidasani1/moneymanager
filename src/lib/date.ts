export type PeriodKind = 'day' | 'week' | 'month' | 'year' | 'all' | 'custom'

export interface PeriodPrefs {
  weekStart: 0 | 1
  monthStartDay: number
}

export interface Range {
  start: string
  end: string
}

const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const fromKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const todayKey = () => toKey(new Date())
export const nowTime = () => {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const addDays = (k: string, n: number) => {
  const d = fromKey(k)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

const fmt = (k: string, opts: Intl.DateTimeFormatOptions) => fromKey(k).toLocaleDateString('en-GB', opts)

export const dayHeading = (k: string) => {
  const date = fmt(k, { day: 'numeric', month: 'short', year: 'numeric' })
  if (k === todayKey()) return `Today · ${date}`
  if (k === addDays(todayKey(), -1)) return `Yesterday · ${date}`
  return `${fmt(k, { weekday: 'long' })} · ${date}`
}

/** Inclusive start and end date keys for the period containing `anchor`. */
export function periodRange(kind: PeriodKind, anchor: string, prefs: PeriodPrefs, custom?: Range): Range {
  const d = fromKey(anchor)
  switch (kind) {
    case 'day':
      return { start: anchor, end: anchor }
    case 'week': {
      const start = addDays(anchor, -((d.getDay() - prefs.weekStart + 7) % 7))
      return { start, end: addDays(start, 6) }
    }
    case 'month': {
      const s = prefs.monthStartDay
      const month = d.getDate() >= s ? d.getMonth() : d.getMonth() - 1
      return {
        start: toKey(new Date(d.getFullYear(), month, s)),
        end: toKey(new Date(d.getFullYear(), month + 1, s - 1)),
      }
    }
    case 'year':
      return { start: `${d.getFullYear()}-01-01`, end: `${d.getFullYear()}-12-31` }
    case 'custom': {
      if (!custom) return { start: anchor, end: anchor }
      const [start, end] = [custom.start, custom.end].sort()
      return { start, end }
    }
    case 'all':
      return { start: '0000-01-01', end: '9999-12-31' }
  }
}

/** Anchor date for the previous (-1) or next (+1) period. */
export function shiftAnchor(kind: PeriodKind, anchor: string, dir: 1 | -1, prefs: PeriodPrefs): string {
  if (kind === 'all' || kind === 'custom') return anchor
  const { start, end } = periodRange(kind, anchor, prefs)
  return dir === 1 ? addDays(end, 1) : periodRange(kind, addDays(start, -1), prefs).start
}

export function periodLabel(kind: PeriodKind, range: Range, prefs: PeriodPrefs): string {
  const short: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
  if (kind === 'all') return 'All time'
  if (kind === 'day') return fmt(range.start, { ...short, year: 'numeric' })
  if (kind === 'year') return range.start.slice(0, 4)
  if (kind === 'month' && prefs.monthStartDay === 1) return fmt(range.start, { month: 'long', year: 'numeric' })
  return `${fmt(range.start, short)} – ${fmt(range.end, { ...short, year: 'numeric' })}`
}
