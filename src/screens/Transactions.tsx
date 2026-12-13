import { Download, Search, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Calendar } from '../components/Calendar'
import { initialPeriod, PeriodBar } from '../components/PeriodBar'
import { TxnRow } from '../components/TxnRow'
import { Button, IconButton, Label, Segmented, Sheet, useToast } from '../components/ui'
import { useData } from '../data'
import { deleteTxn } from '../db/repo'
import type { Txn } from '../db/types'
import { toBase } from '../lib/balance'
import { saveFile, toCsv } from '../lib/csv'
import { dayHeading, periodRange, todayKey } from '../lib/date'
import { filterTxns, noFilters, type Filters } from '../lib/filter'
import { formatMoney, parseAmount } from '../lib/money'
import { counted } from '../lib/owed'

const PAGE = 150

export function Transactions({ onEdit, startSearching }: { onEdit: (t: Txn) => void; startSearching?: boolean }) {
  const data = useData()
  const { txns, settings, accounts, categories, trips, accountById } = data
  const toast = useToast()
  const [period, setPeriod] = useState(initialPeriod)
  const [filters, setFilters] = useState<Filters>(noFilters)
  const [searching, setSearching] = useState(!!startSearching)
  const [filterOpen, setFilterOpen] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [view, setView] = useState<'list' | 'calendar'>('list')

  const set = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setLimit(PAGE)
  }
  const range = periodRange(period.kind, period.anchor, settings, period.custom)
  const list = filterTxns(txns, filters, range, data)
  const sum = (items: Txn[], type: 'expense' | 'income') =>
    items.reduce((s, t) => (t.type === type ? s + toBase(counted(t), accountById.get(t.accountId)) : s), 0)
  const money = (v: number) => formatMoney(v, settings.currency)
  const extraFilters = [filters.categoryId, filters.tripId, filters.min !== null, filters.max !== null].filter(Boolean).length

  const groups = new Map<string, Txn[]>()
  for (const t of list.slice(0, limit)) groups.set(t.date, [...(groups.get(t.date) ?? []), t])
  const dayTotals = new Map<string, { out: number; in: number }>()
  for (const t of list) {
    const d = dayTotals.get(t.date) ?? { out: 0, in: 0 }
    const value = toBase(counted(t), accountById.get(t.accountId))
    if (t.type === 'expense') d.out += value
    if (t.type === 'income') d.in += value
    dayTotals.set(t.date, d)
  }

  async function remove(t: Txn) {
    const undo = await deleteTxn(t)
    toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => void undo() } })
  }

  async function exportCsv() {
    try {
      await saveFile(`transactions-${todayKey()}.csv`, toCsv(list, accounts, categories, trips), 'text/csv')
    } catch {
      toast({ message: "Couldn't export the file" })
    }
  }

  return (
    <>
      <header className="sticky top-0 z-20 space-y-2 bg-bg/70 backdrop-blur-xl px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2">
        <div className="flex items-center gap-1">
          <h1 className="min-w-0 flex-1 font-display text-4xl"><em className="text-accent">Activity</em></h1>
          <IconButton label="Search" active={searching} onClick={() => { setSearching(!searching); set({ query: '' }) }}>
            <Search size={20} />
          </IconButton>
          <IconButton label={`Filters${extraFilters ? ` (${extraFilters} on)` : ''}`} active={extraFilters > 0} onClick={() => setFilterOpen(true)}>
            <SlidersHorizontal size={20} />
          </IconButton>
          <IconButton label="Export these as CSV" disabled={!list.length} onClick={() => void exportCsv()}>
            <Download size={20} />
          </IconButton>
        </div>
        {searching && (
          <input autoFocus type="search" className="field" placeholder="Search notes, merchants, categories, amounts…" value={filters.query} onChange={(e) => set({ query: e.target.value })} />
        )}
      </header>

      <div className="space-y-2 px-4 pb-3">
        <select aria-label="Account" className="field" value={filters.accountId} onChange={(e) => set({ accountId: e.target.value })}>
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <Segmented label="View" quiet value={view} onChange={setView} options={[{ value: 'list', label: 'List' }, { value: 'calendar', label: 'Calendar' }]} />
        {view === 'list' && <Segmented
          label="Type"
          value={filters.type}
          onChange={(type) => set({ type })}
          options={[{ value: 'all', label: 'Everything' }, { value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfers' }]}
        />}
        {view === 'list' && !filters.query && <PeriodBar period={period} onChange={(p) => { setPeriod(p); setLimit(PAGE) }} />}
      </div>

      {view === 'calendar' ? (
        <div className="px-4">
          {/* The calendar picks its own days; account, filters and search still apply. */}
          <Calendar txns={filterTxns(txns, { ...filters, type: 'all' }, periodRange('all', todayKey(), settings), data)} onEdit={onEdit} onDelete={(t) => void remove(t)} />
        </div>
      ) : (
      <div className="space-y-4 px-4">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted">
            {list.length} {list.length === 1 ? 'entry' : 'entries'}{filters.query && ' · all time'}
          </span>
          <span className="flex gap-3 font-semibold tabular-nums">
            {(filters.type === 'all' || filters.type === 'expense') && <span>Spent {money(sum(list, 'expense'))}</span>}
            {(filters.type === 'all' || filters.type === 'income') && <span className="text-accent">Earned {money(sum(list, 'income'))}</span>}
          </span>
        </div>

        {!list.length && (
          <div className="py-16 text-center">
            <p className="text-4xl" aria-hidden>{filters.query || extraFilters ? '🔍' : '🌤️'}</p>
            <p className="mt-3 font-medium">{filters.query || extraFilters ? 'Nothing matches' : 'Nothing here yet'}</p>
            <p className="mt-1 text-sm text-muted">
              {filters.query || extraFilters ? 'Try a different search or filter.' : 'Tap + to add something for this period.'}
            </p>
          </div>
        )}

        {[...groups].map(([date, items]) => (
          <section key={date}>
            <h2 className="mb-1.5 flex justify-between text-xs font-semibold text-muted">
              <span>{dayHeading(date)}</span>
              <span className="tabular-nums">
                {dayTotals.get(date)!.out > 0 && money(dayTotals.get(date)!.out)}
              </span>
            </h2>
            <ul className="space-y-1.5">
              {items.map((t) => (
                <TxnRow key={t.id} txn={t} onEdit={() => onEdit(t)} onDelete={() => void remove(t)} />
              ))}
            </ul>
          </section>
        ))}
        {list.length > limit && <Button kind="plain" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
      </div>
      )}

      {filterOpen && <FilterSheet filters={filters} onApply={set} onClose={() => setFilterOpen(false)} />}
    </>
  )
}

function FilterSheet({ filters, onApply, onClose }: { filters: Filters; onApply: (patch: Partial<Filters>) => void; onClose: () => void }) {
  const { categories, trips } = useData()
  const [categoryId, setCategoryId] = useState(filters.categoryId)
  const [tripId, setTripId] = useState(filters.tripId)
  const [min, setMin] = useState(filters.min === null ? '' : String(filters.min / 100))
  const [max, setMax] = useState(filters.max === null ? '' : String(filters.max / 100))

  const apply = (patch: Partial<Filters>) => {
    onApply(patch)
    onClose()
  }

  return (
    <Sheet
      title="Filters"
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button kind="plain" onClick={() => apply({ categoryId: '', tripId: '', min: null, max: null })}>Clear</Button>
          <Button onClick={() => apply({ categoryId, tripId, min: parseAmount(min), max: parseAmount(max) })}>Apply</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Label text="Category">
          <select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Any category</option>
            {(['expense', 'income'] as const).map((kind) => (
              <optgroup key={kind} label={kind === 'expense' ? 'Expenses' : 'Income'}>
                {categories.filter((c) => c.kind === kind && !c.parentId).flatMap((c) => [
                  <option key={c.id} value={c.id}>{c.name}</option>,
                  ...categories.filter((s) => s.parentId === c.id).map((s) => (
                    <option key={s.id} value={s.id}>&nbsp;&nbsp;&nbsp;&nbsp;{s.name}</option>
                  )),
                ])}
              </optgroup>
            ))}
          </select>
        </Label>
        {trips.length > 0 && (
          <Label text="Trip / event">
            <select className="field" value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">Any or none</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>
              ))}
            </select>
          </Label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Label text="Amount from"><input className="field" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></Label>
          <Label text="Amount to"><input className="field" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></Label>
        </div>
      </div>
    </Sheet>
  )
}
