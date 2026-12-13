import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { BudgetBar } from '../components/BudgetBar'
import { CategoryIcon } from '../components/CategoryIcon'
import { TxnRow } from '../components/TxnRow'
import { BackButton, Button, IconButton, Label, Sheet, useToast } from '../components/ui'
import { useData } from '../data'
import { deleteTrip, deleteTxn, saveTrip } from '../db/repo'
import type { Trip, Txn } from '../db/types'
import { toBase } from '../lib/balance'
import { breakdown, formatShare } from '../lib/breakdown'
import { level } from '../lib/budget'
import { dayHeading } from '../lib/date'
import { counted } from '../lib/owed'
import { newId } from '../lib/id'
import { formatMoney, parseAmount } from '../lib/money'

const EMOJIS = ['✈️', '🌿', '🌆', '🏖️', '⛰️', '🚗', '🎂', '🎉', '💍', '🏕️']

const short = (k: string) => k.split('-').reverse().join('/')
const span = (t: Trip) => [t.startDate, t.endDate].filter(Boolean).map((d) => short(d!)).join(' – ')

export function Trips({ onBack, onEdit }: { onBack: () => void; onEdit: (t: Txn) => void }) {
  const data = useData()
  const { trips, txns, settings, accountById } = data
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Trip | 'new' | null>(null)
  const open = trips.find((t) => t.id === openId)

  const spentOn = (id: string) =>
    txns.reduce((s, t) => (t.tripId === id && t.type === 'expense' ? s + toBase(counted(t), accountById.get(t.accountId)) : s), 0)
  const money = (v: number) => formatMoney(v, settings.currency)
  const sorted = [...trips].sort((a, b) => Number(b.active) - Number(a.active) || (b.startDate ?? '').localeCompare(a.startDate ?? ''))

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      {open ? (
        <TripDetail trip={open} onBack={() => setOpenId(null)} onEditTrip={() => setEditing(open)} onEdit={onEdit} />
      ) : (
        <>
          <div className="flex items-center gap-1">
            <BackButton onClick={onBack} />
            <h1 className="font-display text-4xl">Trips &amp; <em className="text-accent">events</em></h1>
          </div>
          {!trips.length && <p className="py-10 text-center text-sm text-muted">Group spending for a holiday or a party, and see what it all cost.</p>}
          <ul className="space-y-1.5">
            {sorted.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => setOpenId(t.id)} className="block w-full rounded-2xl border border-line bg-surface p-3 text-left">
                  <span className="flex items-center gap-3">
                    <span aria-hidden className="text-2xl">{t.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{t.name}</span>
                      <span className="block text-[13px] text-muted">{t.active ? <span className="font-semibold text-accent">Active now</span> : span(t) || 'No dates'}</span>
                    </span>
                    <span className="text-[17px] font-bold tabular-nums">{money(spentOn(t.id))}</span>
                  </span>
                  {!!t.budget && (
                    <span className="mt-2 block">
                      <BudgetBar name="Budget" spent={spentOn(t.id)} limit={t.budget} level={level(spentOn(t.id), t.budget)} currency={settings.currency} />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <Button kind="plain" onClick={() => setEditing('new')}><Plus size={18} /> New trip or event</Button>
        </>
      )}
      {editing && <TripSheet trip={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function TripDetail({ trip, onBack, onEditTrip, onEdit }: { trip: Trip; onBack: () => void; onEditTrip: () => void; onEdit: (t: Txn) => void }) {
  const data = useData()
  const { txns, settings, accountById, categoryById } = data
  const toast = useToast()
  const list = txns
    .filter((t) => t.tripId === trip.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
  const spending = list.filter((t) => t.type === 'expense')
  const { total, rows } = breakdown(spending, accountById, categoryById)
  const days = new Map<string, number>()
  for (const t of spending) days.set(t.date, (days.get(t.date) ?? 0) + toBase(counted(t), accountById.get(t.accountId)))
  const byDay = [...days].sort(([a], [b]) => a.localeCompare(b))
  const biggest = Math.max(1, ...days.values())
  const money = (v: number) => formatMoney(v, settings.currency)

  async function remove(t: Txn) {
    const undo = await deleteTxn(t)
    toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => void undo() } })
  }

  return (
    <>
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="min-w-0 flex-1 truncate font-display text-4xl">{trip.name}</h1>
        <IconButton label="Edit trip" onClick={onEditTrip}><Pencil size={20} /></IconButton>
      </div>
      <div className="hero-glow rounded-3xl p-4 text-center">
        <p aria-hidden className="text-3xl">{trip.emoji}</p>
        <p className="font-display text-5xl">{money(total)}</p>
        <p className="eyebrow">{span(trip) || `${byDay.length} days with spending`}</p>
        {!!trip.budget && <div className="mt-3 text-left"><BudgetBar name="Trip budget" spent={total} limit={trip.budget} level={level(total, trip.budget)} currency={settings.currency} /></div>}
      </div>
      <Button kind={trip.active ? 'plain' : 'primary'} onClick={() => void saveTrip({ ...trip, active: !trip.active })}>
        {trip.active ? 'Stop tagging new entries' : 'Make active: tag new entries'}
      </Button>

      {!list.length ? (
        <p className="py-8 text-center text-sm text-muted">Nothing tagged yet. Make it active, or open an entry and pick this trip.</p>
      ) : (
        <>
          <h2 className="pt-2 font-semibold">By category</h2>
          <ul className="space-y-1.5">
            {rows.map((r) => {
              const c = categoryById.get(r.id)
              return (
                <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2">
                  <CategoryIcon icon={c?.icon ?? 'other'} color={c?.color ?? '#7c7c84'} size={36} />
                  <span className="min-w-0 flex-1 truncate">{c?.name ?? 'Uncategorised'}</span>
                  <span className="text-sm text-muted">{formatShare(r.share)}</span>
                  <span className="font-bold tabular-nums">{money(r.total)}</span>
                </li>
              )
            })}
          </ul>

          <h2 className="pt-2 font-semibold">Per day</h2>
          <ul className="space-y-2 rounded-2xl border border-line bg-surface p-3">
            {byDay.map(([date, value]) => (
              <li key={date}>
                <div className="flex justify-between text-sm"><span>{dayHeading(date)}</span><span className="font-semibold tabular-nums">{money(value)}</span></div>
                <div aria-hidden className="mt-1 h-1.5 rounded-full bg-fill" style={{ width: `${Math.max(2, (value / biggest) * 100)}%` }} />
              </li>
            ))}
          </ul>

          <h2 className="pt-2 font-semibold">Entries</h2>
          <ul className="space-y-1.5">
            {list.map((t) => <TxnRow key={t.id} txn={t} onEdit={() => onEdit(t)} onDelete={() => void remove(t)} />)}
          </ul>
        </>
      )}
    </>
  )
}

function TripSheet({ trip, onClose }: { trip?: Trip; onClose: () => void }) {
  const [name, setName] = useState(trip?.name ?? '')
  const [emoji, setEmoji] = useState(trip?.emoji ?? '✈️')
  const [startDate, setStart] = useState(trip?.startDate ?? '')
  const [endDate, setEnd] = useState(trip?.endDate ?? '')
  const [budget, setBudgetText] = useState(trip?.budget ? String(trip.budget / 100) : '')
  const [active, setActive] = useState(trip?.active ?? false)
  const [error, setError] = useState('')

  async function save() {
    if (!name.trim()) return setError('Give it a name')
    const amount = budget.trim() ? parseAmount(budget) : 0
    if (amount === null || amount < 0) return setError('Budget must be a number')
    if (startDate && endDate && endDate < startDate) return setError('It ends before it starts')
    await saveTrip({
      id: trip?.id ?? newId(),
      name: name.trim(),
      emoji: emoji.trim() || '✈️',
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      budget: amount || undefined,
      active,
      isDemo: trip?.isDemo,
    })
    onClose()
  }

  return (
    <Sheet title={trip ? 'Edit trip' : 'New trip or event'} onClose={onClose} footer={<Button onClick={() => void save()}>Save</Button>}>
      <div className="space-y-3">
        <Label text="Name"><input className="field" value={name} placeholder="Coorg Trip, Birthday party…" onChange={(e) => setName(e.target.value)} /></Label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex gap-1 overflow-x-auto" role="group" aria-label="Emoji">
          {EMOJIS.map((e) => (
            <button key={e} type="button" aria-pressed={emoji === e} onClick={() => setEmoji(e)} className={`size-11 shrink-0 rounded-xl text-2xl ${emoji === e ? 'bg-surface2 ring-2 ring-fill' : ''}`}>{e}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Label text="Starts (optional)"><input type="date" className="field" value={startDate} onChange={(e) => setStart(e.target.value)} /></Label>
          <Label text="Ends (optional)"><input type="date" className="field" value={endDate} onChange={(e) => setEnd(e.target.value)} /></Label>
        </div>
        <Label text="Budget (optional)"><input className="field" inputMode="decimal" value={budget} onChange={(e) => setBudgetText(e.target.value)} /></Label>
        <label className="flex min-h-12 items-center gap-3 rounded-xl bg-surface2 px-3 py-2">
          <span className="flex-1 text-sm">Active<span className="block text-xs text-muted">New entries get this tag automatically</span></span>
          <input type="checkbox" className="size-6 accent-[var(--fill)]" checked={active} onChange={(e) => setActive(e.target.checked)} />
        </label>
        {trip && (
          <Button
            kind="danger"
            onClick={() => {
              if (confirm(`Delete "${trip.name}"? Its entries are kept, without the tag.`)) void deleteTrip(trip.id).then(onClose)
            }}
          >
            Delete trip
          </Button>
        )}
      </div>
    </Sheet>
  )
}
