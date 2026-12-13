import { ArrowLeftRight, CreditCard, Landmark, PiggyBank, Plus, Smartphone, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Button, Label, Sheet } from '../components/ui'
import { useData } from '../data'
import { db } from '../db/db'
import { isAccountUsed } from '../db/repo'
import type { Account, AccountType } from '../db/types'
import { balances, toBase, totalInBase } from '../lib/balance'
import { newId } from '../lib/id'
import { CURRENCIES, formatMoney, parseAmount } from '../lib/money'

const TYPES: Record<AccountType, { label: string; Icon: typeof Wallet }> = {
  cash: { label: 'Cash', Icon: Wallet },
  bank: { label: 'Bank', Icon: Landmark },
  card: { label: 'Card', Icon: CreditCard },
  wallet: { label: 'Wallet (UPI, Paytm…)', Icon: Smartphone },
  savings: { label: 'Savings', Icon: PiggyBank },
}

export function Accounts({ onTransfer }: { onTransfer: () => void }) {
  const { accounts, txns, settings } = useData()
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const byId = balances(accounts, txns)
  const active = accounts.filter((a) => !a.archived)
  const archived = accounts.filter((a) => a.archived)

  const card = (a: Account) => {
    const { Icon, label } = TYPES[a.type]
    const balance = byId.get(a.id) ?? 0
    return (
      <li key={a.id}>
        <button type="button" onClick={() => setEditing(a)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5 text-left">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface2 text-accent"><Icon size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{a.name}</span>
            <span className="block truncate text-xs text-muted">{label.split(' (')[0]} · {a.currency}</span>
          </span>
          <span className="text-right">
            <span className={`block font-semibold tabular-nums ${balance < 0 ? 'text-danger' : ''}`}>{formatMoney(balance, a.currency)}</span>
            {a.currency !== settings.currency && (
              <span className="block text-xs text-muted tabular-nums">≈ {formatMoney(toBase(balance, a), settings.currency)}</span>
            )}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <h1 className="font-display text-4xl">Your <em className="text-accent">accounts</em></h1>
      <div className="hero-glow my-4 rounded-3xl p-5 text-center">
        <p className="eyebrow">Total balance</p>
        <p className="font-display text-5xl">{formatMoney(totalInBase(active, byId), settings.currency)}</p>
      </div>
      <ul className="space-y-1.5">{active.map(card)}</ul>
      {archived.length > 0 && (
        <>
          <h2 className="mt-5 mb-1.5 text-xs font-semibold text-muted">Archived · not counted in the total</h2>
          <ul className="space-y-1.5 opacity-60">{archived.map(card)}</ul>
        </>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button kind="plain" onClick={() => setEditing('new')}><Plus size={18} /> Account</Button>
        <Button kind="plain" onClick={onTransfer} disabled={active.length < 2}><ArrowLeftRight size={18} /> Transfer</Button>
      </div>
      {editing && <AccountSheet account={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function AccountSheet({ account, onClose }: { account?: Account; onClose: () => void }) {
  const { accounts, txns, settings } = useData()
  // What the entries add up to on their own; the starting balance covers the rest.
  const net = account ? (balances([account], txns).get(account.id) ?? 0) - account.startingBalance : 0
  const shown = account ? String((account.startingBalance + net) / 100) : ''
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'bank')
  const [currency, setCurrency] = useState(account?.currency ?? settings.currency)
  const [amount, setAmount] = useState(shown)
  const [rate, setRate] = useState(account && account.currency !== settings.currency ? String(account.rateToBase) : '')
  const [error, setError] = useState('')
  const [used, setUsed] = useState<boolean>()

  if (account && used === undefined) void isAccountUsed(account.id).then(setUsed)
  const foreign = currency !== settings.currency

  async function save() {
    const typed = amount.trim() ? parseAmount(amount) : 0
    // Left alone, the starting balance stays exactly as it was.
    const startingBalance = account && amount === shown ? account.startingBalance : typed === null ? null : typed - net
    const rateToBase = foreign ? Number(rate) : 1
    if (!name.trim()) return setError('Give the account a name')
    if (startingBalance === null) return setError('Balance must be a number')
    if (!(rateToBase > 0)) return setError(`Enter what 1 ${currency} is worth in ${settings.currency}`)
    await db.accounts.put({
      ...account,
      id: account?.id ?? newId(),
      name: name.trim(),
      type,
      currency,
      startingBalance,
      rateToBase,
      order: account?.order ?? Math.max(-1, ...accounts.map((a) => a.order)) + 1,
      archived: account?.archived ?? false,
    })
    onClose()
  }

  return (
    <Sheet title={account ? 'Edit account' : 'New account'} onClose={onClose} footer={<Button onClick={() => void save()}>Save account</Button>}>
      <div className="space-y-3">
        <Label text="Name"><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="HDFC, Paytm, Cash…" /></Label>
        <Label text="Type">
          <select className="field" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {Object.entries(TYPES).map(([value, t]) => (
              <option key={value} value={value}>{t.label}</option>
            ))}
          </select>
        </Label>
        <div className="grid grid-cols-2 gap-3">
          <Label text={used ? 'Currency (locked once used)' : 'Currency'}>
            <select className="field" value={currency} disabled={used} onChange={(e) => setCurrency(e.target.value)}>
              {[...new Set([settings.currency, ...CURRENCIES])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Label>
          <Label text={account ? 'Balance now' : 'Starting balance'}>
            <input className="field" inputMode="text" value={amount} placeholder="0" onChange={(e) => setAmount(e.target.value)} />
          </Label>
        </div>
        {account && <p className="text-xs text-muted">Doesn't match your real balance? Type the right figure. Your entries stay as they are.</p>}
        {foreign && (
          <Label text={`Exchange rate: 1 ${currency} = how many ${settings.currency}?`}>
            <input className="field" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </Label>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {account && (
          <Button kind="plain" onClick={() => void db.accounts.update(account.id, { archived: !account.archived }).then(onClose)}>
            {account.archived ? 'Restore account' : 'Archive account'}
          </Button>
        )}
        {account && used === false && (
          <Button
            kind="danger"
            onClick={() => {
              if (confirm(`Delete "${account.name}"?`)) void db.accounts.delete(account.id).then(onClose)
            }}
          >
            Delete account
          </Button>
        )}
        {account && used && <p className="text-xs text-muted">This account has transactions or favourites, so it can be archived but not deleted.</p>}
      </div>
    </Sheet>
  )
}
