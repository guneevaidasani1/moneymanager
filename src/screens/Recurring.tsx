import { Plus } from 'lucide-react'
import { useState } from 'react'
import { CategoryIcon } from '../components/CategoryIcon'
import { DueCard } from '../components/DueCard'
import { BackButton, Button, Label, Segmented, Sheet } from '../components/ui'
import { useData } from '../data'
import { db } from '../db/db'
import { runRecurring } from '../db/repo'
import type { Kind, Recurring as Item } from '../db/types'
import { dayHeading, todayKey } from '../lib/date'
import { newId } from '../lib/id'
import { formatMoney, parseAmount } from '../lib/money'
import { dueCount, type Frequency } from '../lib/recurrence'

const EVERY: Record<Frequency, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }

export function Recurring({ onBack }: { onBack: () => void }) {
  const { recurring, accountById, categoryById } = useData()
  const [editing, setEditing] = useState<Item | 'new' | null>(null)

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="font-display text-4xl">Regular <em className="text-accent">payments</em></h1>
      </div>
      <DueCard />
      {!recurring.length && <p className="py-10 text-center text-sm text-muted">Add rent, subscriptions or EMIs once, and stop typing them every month.</p>}
      <ul className="space-y-1.5">
        {[...recurring].sort((a, b) => a.nextDue.localeCompare(b.nextDue)).map((r) => {
          const c = categoryById.get(r.template.categoryId ?? '')
          return (
            <li key={r.id}>
              <button type="button" onClick={() => setEditing(r)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 text-left">
                <CategoryIcon icon={c?.icon ?? 'other'} color={c?.color ?? '#7c7c84'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="block truncate text-[13px] text-muted">{EVERY[r.frequency]} · {r.autoCreate ? 'adds itself' : 'asks you'} · next {r.nextDue.split('-').reverse().join('/')}</span>
                </span>
                <span className={`font-bold tabular-nums ${r.template.type === 'income' ? 'text-accent' : ''}`}>{formatMoney(r.template.amount, accountById.get(r.template.accountId)?.currency)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <Button kind="plain" onClick={() => setEditing('new')}><Plus size={18} /> New regular payment</Button>
      {editing && <RecurringSheet item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function RecurringSheet({ item, onClose }: { item?: Item; onClose: () => void }) {
  const { accounts, categories, settings } = useData()
  const usable = accounts.filter((a) => !a.archived || a.id === item?.template.accountId)
  const [kind, setKind] = useState<Kind>(item?.template.type === 'income' ? 'income' : 'expense')
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? String(item.template.amount / 100) : '')
  const [categoryId, setCategory] = useState(item?.template.categoryId ?? '')
  const [accountId, setAccount] = useState(item?.template.accountId ?? settings.lastAccountId ?? usable[0]?.id ?? '')
  const [frequency, setFrequency] = useState<Frequency>(item?.frequency ?? 'monthly')
  const [next, setNext] = useState(item?.nextDue ?? todayKey())
  const [auto, setAuto] = useState(item?.autoCreate ?? false)
  const [error, setError] = useState('')

  const choices = categories.filter((c) => c.kind === kind && !c.parentId)
  const changed = !item || next !== item.nextDue || frequency !== item.frequency
  const backlog = changed && next < todayKey() ? dueCount(next, frequency, todayKey()) : 0

  async function save() {
    const value = parseAmount(amount)
    if (!name.trim()) return setError('Give it a name')
    if (!value || value < 0) return setError('Enter an amount')
    if (!choices.some((c) => c.id === categoryId)) return setError('Choose a category')
    if (!usable.some((a) => a.id === accountId)) return setError('Choose an account')
    if (!next) return setError('Choose the next payment date')
    await db.recurring.put({
      id: item?.id ?? newId(),
      name: name.trim(),
      template: {
        ...item?.template,
        type: kind,
        amount: value,
        accountId,
        categoryId,
        subcategoryId: categoryId === item?.template.categoryId ? item?.template.subcategoryId : undefined,
        note: name.trim(),
      },
      frequency,
      // Keep the original anchor unless the schedule itself changed, so "the 31st" survives February.
      startDate: changed ? next : item.startDate,
      nextDue: next,
      autoCreate: auto,
      isDemo: item?.isDemo,
    })
    await runRecurring()
    onClose()
  }

  return (
    <Sheet title={item ? 'Edit regular payment' : 'New regular payment'} onClose={onClose} footer={<Button onClick={() => void save()}>Save</Button>}>
      <div className="space-y-3">
        <Segmented label="Type" value={kind} onChange={(k) => { setKind(k); setCategory('') }} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
        <Label text="Name"><input className="field" value={name} placeholder="Rent, Netflix, Car EMI…" onChange={(e) => setName(e.target.value)} /></Label>
        <Label text="Amount"><input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Label>
        <Label text="Category">
          <select className="field" value={categoryId} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Choose…</option>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Label>
        <Label text="Account">
          <select className="field" value={accountId} onChange={(e) => setAccount(e.target.value)}>
            {usable.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Label text="Repeats">
            <select className="field" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
              {Object.entries(EVERY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Label>
          <Label text="Next payment on"><input type="date" className="field" value={next} onChange={(e) => setNext(e.target.value)} /></Label>
        </div>
        <Segmented label="When it's due" value={auto ? 'auto' : 'ask'} onChange={(v) => setAuto(v === 'auto')} options={[{ value: 'ask', label: 'Ask me' }, { value: 'auto', label: 'Add by itself' }]} />
        {backlog > 0 && <p className="text-sm text-warn">{auto ? 'This will add' : 'You will be asked about'} {backlog} past {backlog === 1 ? 'payment' : 'payments'}, from {dayHeading(next)}.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {item && (
          <Button kind="danger" onClick={() => { if (confirm(`Stop "${item.name}"? Entries already added are kept.`)) void db.recurring.delete(item.id).then(onClose) }}>
            Delete regular payment
          </Button>
        )}
      </div>
    </Sheet>
  )
}
