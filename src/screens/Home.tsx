import { ChevronDown, Eye, EyeOff, Search } from 'lucide-react'
import { useState } from 'react'
import { BudgetBar } from '../components/BudgetBar'
import { CategoryIcon } from '../components/CategoryIcon'
import { DueCard } from '../components/DueCard'
import { Donut, type Slice } from '../components/Donut'
import { InsightsCard } from '../components/InsightsCard'
import { ReminderCard } from '../components/ReminderCard'
import { initialPeriod, PeriodBar } from '../components/PeriodBar'
import { TxnRow } from '../components/TxnRow'
import { IconButton, Segmented, useToast } from '../components/ui'
import { useData } from '../data'
import { deleteTxn, updateSettings } from '../db/repo'
import type { Kind, Txn } from '../db/types'
import { balances, totalInBase } from '../lib/balance'
import { breakdown, formatShare, topMerchants, type CategoryShare } from '../lib/breakdown'
import { budgetProgress } from '../lib/budget'
import { periodRange, todayKey } from '../lib/date'
import { filterTxns, noFilters } from '../lib/filter'
import { formatMoney } from '../lib/money'
import type { Page } from './More'

/** Slices beyond this are drawn as one, to keep the ring readable. */
const MAX_SLICES = 7
const REST = 'rest'
const GREY = '#7c7c84'

export function Home({ onEdit, onOpen, onAdd, onSearch }: {
  onEdit: (t: Txn) => void
  onOpen: (page: Page) => void
  onAdd: () => void
  onSearch: () => void
}) {
  const data = useData()
  const { accounts, txns, settings, categoryById, accountById } = data
  const toast = useToast()
  const [accountId, setAccountId] = useState('')
  const [kind, setKind] = useState<Kind>('expense')
  const [period, setPeriod] = useState(initialPeriod)
  const [selected, setSelected] = useState<string | null>(null)
  const [listBy, setListBy] = useState<'category' | 'merchant'>('category')
  const [openMerchant, setOpenMerchant] = useState<string | null>(null)

  const account = accountById.get(accountId)
  const byId = balances(accounts, txns)
  const balance = account
    ? formatMoney(byId.get(account.id) ?? 0, account.currency)
    : formatMoney(totalInBase(accounts.filter((a) => !a.archived), byId), settings.currency)

  const range = periodRange(period.kind, period.anchor, settings, period.custom)
  const list = filterTxns(txns, { ...noFilters, type: kind, accountId: account?.id ?? '' }, range, data)
  const { total, rows } = breakdown(list, accountById, categoryById)
  const month = periodRange('month', todayKey(), settings)
  const thisMonth = (type: Kind) =>
    breakdown(filterTxns(txns, { ...noFilters, type, accountId: account?.id ?? '' }, month, data), accountById, categoryById).total
  const money = (v: number) => formatMoney(v, settings.currency)
  const merchants = topMerchants(list, accountById)
  const progress = budgetProgress(txns, data)
  // Keep Home calm: the month's limit, plus any category that is running out.
  const close = progress.filter((p) => !p.budget.categoryId || p.level !== 'ok').slice(0, 3)
  const headline = close.length ? close : progress.slice(0, 1)
  const nameOf = (id: string) => categoryById.get(id)?.name ?? 'Uncategorised'
  const colorOf = (id: string) => categoryById.get(id)?.color ?? GREY

  const shown = rows.length > MAX_SLICES + 1 ? rows.slice(0, MAX_SLICES) : rows
  const slices: Slice[] = shown.map((r) => ({ id: r.id, name: nameOf(r.id), color: colorOf(r.id), value: r.total }))
  if (shown.length < rows.length) {
    slices.push({ id: REST, name: 'Everything else', color: GREY, value: total - shown.reduce((s, r) => s + r.total, 0) })
  }

  // Ignore a selection that the current period or account no longer contains.
  const current = rows.find((r) => r.id === selected)
  const restSelected = selected === REST && slices.some((s) => s.id === REST)
  const caption = current
    ? `${nameOf(current.id)} · ${formatShare(current.share)}`
    : restSelected
      ? 'Everything else'
      : kind === 'expense' ? 'Spent' : 'Earned'
  const centre = current?.total ?? (restSelected ? slices.at(-1)!.value : total)
  const toggle = (id: string) => setSelected((s) => (s === id ? null : id))

  async function remove(t: Txn) {
    const undo = await deleteTxn(t)
    toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => void undo() } })
  }

  const row = (r: CategoryShare) => {
    const open = current?.id === r.id
    const category = categoryById.get(r.id)
    return (
      <li key={r.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
        <button type="button" aria-expanded={open} onClick={() => toggle(r.id)} className="flex min-h-16 w-full items-center gap-3 px-3 text-left">
          <CategoryIcon icon={category?.icon ?? 'other'} color={colorOf(r.id)} selected={open} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{nameOf(r.id)}</span>
            <span className="block text-[13px] text-muted">{formatShare(r.share)}</span>
          </span>
          <span className="text-[17px] font-bold tabular-nums">{money(r.total)}</span>
          <ChevronDown size={18} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div className="animate-fade border-t border-line px-2 pt-2 pb-2">
            {r.subs.length > 0 && (
              <dl className="mb-2 space-y-1 px-2 text-sm">
                {r.subs.map((s) => (
                  <div key={s.id} className="flex gap-3">
                    <dt className="flex-1 truncate">{categoryById.get(s.id)?.name ?? 'Other'}</dt>
                    <dd className="text-muted">{formatShare(s.share)}</dd>
                    <dd className="font-semibold tabular-nums">{money(s.total)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <ul className="space-y-1">
              {r.txns.slice(0, 20).map((t) => (
                <TxnRow key={t.id} txn={t} onEdit={() => onEdit(t)} onDelete={() => void remove(t)} />
              ))}
            </ul>
            {r.txns.length > 20 && <p className="pt-2 text-center text-xs text-muted">Showing the latest 20 of {r.txns.length}. See Activity for the rest.</p>}
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="space-y-4 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <header className="hero-glow rounded-3xl px-2 pt-2 pb-4 text-center">
        <div className="flex items-center justify-between">
          <IconButton label={settings.hideAmounts ? 'Show amounts' : 'Hide amounts'} onClick={() => void updateSettings({ hideAmounts: !settings.hideAmounts })}>
            {settings.hideAmounts ? <EyeOff size={20} /> : <Eye size={20} />}
          </IconButton>
          <span className="eyebrow">Current balance</span>
          <IconButton label="Search everything" onClick={onSearch}><Search size={20} /></IconButton>
        </div>
        <p className={`font-display text-[56px] leading-tight ${balance.startsWith('-') ? 'text-danger' : ''}`}>{balance}</p>
        <select
          aria-label="Account"
          value={account?.id ?? ''}
          onChange={(e) => setAccountId(e.target.value)}
          className="min-h-11 max-w-full rounded-full border border-line bg-bg px-4 text-center font-medium"
        >
          <option value="">All accounts</option>
          {accounts.filter((a) => !a.archived).map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <dl className="mt-3 grid grid-cols-2 divide-x divide-line">
          {(['income', 'expense'] as const).map((k) => (
            <div key={k} className="flex flex-col-reverse items-center">
              <dt className="eyebrow">{k === 'income' ? 'In' : 'Out'} this month</dt>
              <dd className={`font-display text-2xl ${k === 'income' ? 'text-accent' : ''}`}>{money(thisMonth(k))}</dd>
            </div>
          ))}
        </dl>
      </header>

      <DueCard />
      <ReminderCard onAdd={onAdd} onOpen={onOpen} />

      {headline.length > 0 ? (
        <section aria-label="Budgets this month" className="space-y-3 rounded-3xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="eyebrow">Budgets this month</p>
            <button type="button" className="-my-2 min-h-11 pl-4 text-sm font-semibold text-accent" onClick={() => onOpen('budgets')}>See all</button>
          </div>
          {headline.map((p) => (
            <BudgetBar key={p.budget.id} name={p.name} spent={p.spent} limit={p.budget.amount} level={p.level} currency={settings.currency} />
          ))}
        </section>
      ) : (
        <button type="button" onClick={() => onOpen('budgets')} className="min-h-12 w-full rounded-full border border-line text-sm font-semibold text-accent">
          Set a monthly budget
        </button>
      )}

      <InsightsCard onOpen={onOpen} />

      {!txns.some((t) => !t.isDemo) && (
        <button type="button" onClick={() => onOpen('import')} className="min-h-12 w-full rounded-full border border-fill text-sm font-semibold">
          Import your Money Manager history
        </button>
      )}

      <Segmented
        label="Expenses or income"
        value={kind}
        onChange={(k) => { setKind(k); setSelected(null) }}
        options={[{ value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }]}
      />
      <PeriodBar period={period} onChange={setPeriod} />

      <Donut slices={slices} selected={current || restSelected ? selected : null} onSelect={toggle} caption={caption} amount={money(centre)} />

      {rows.length === 0 ? (
        <div className="pb-4 text-center">
          <p className="font-semibold">No {kind === 'expense' ? 'spending' : 'income'} here</p>
          <p className="mt-1 text-sm text-muted">Tap + to add some, or look at another period.</p>
        </div>
      ) : (
        <>
          <Segmented
            label="Group by"
            quiet
            value={listBy}
            onChange={setListBy}
            options={[{ value: 'category', label: 'Categories' }, { value: 'merchant', label: 'Top merchants' }]}
          />
          {listBy === 'category' ? (
            <ul className="space-y-1.5">{rows.map(row)}</ul>
          ) : !merchants.length ? (
            <p className="py-6 text-center text-sm text-muted">No merchants in this period. Add one under an entry's details.</p>
          ) : (
            <ul className="space-y-1.5">
              {merchants.map((m, i) => {
                const open = openMerchant === m.name
                return (
                  <li key={m.name} className="overflow-hidden rounded-2xl border border-line bg-surface">
                    <button type="button" aria-expanded={open} onClick={() => setOpenMerchant(open ? null : m.name)} className="flex min-h-16 w-full items-center gap-3 px-3 text-left">
                      <span className="w-8 text-center font-display text-2xl text-accent">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{m.name}</span>
                        <span className="block text-[13px] text-muted">{m.txns.length} {m.txns.length === 1 ? 'time' : 'times'}</span>
                      </span>
                      <span className="text-[17px] font-bold tabular-nums">{money(m.total)}</span>
                      <ChevronDown size={18} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <ul className="space-y-1 border-t border-line p-2">
                        {m.txns.slice(0, 20).map((t) => <TxnRow key={t.id} txn={t} onEdit={() => onEdit(t)} onDelete={() => void remove(t)} />)}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
