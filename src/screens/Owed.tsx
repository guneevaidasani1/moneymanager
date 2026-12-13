import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { SettleSheet } from '../components/SettleSheet'
import { TxnRow } from '../components/TxnRow'
import { BackButton, Button, useToast } from '../components/ui'
import { useData } from '../data'
import { deleteTxn } from '../db/repo'
import type { Txn } from '../db/types'
import { formatMoney } from '../lib/money'
import { people } from '../lib/owed'

export function Owed({ onBack, onEdit }: { onBack: () => void; onEdit: (t: Txn) => void }) {
  const { txns, accountById, settings } = useData()
  const toast = useToast()
  const [openName, setOpenName] = useState<string | null>(null)
  const [settling, setSettling] = useState(false)
  const list = people(txns, accountById)
  const open = list.find((p) => p.name.toLowerCase() === openName)
  const money = (v: number) => formatMoney(Math.abs(v), settings.currency)
  const owedToYou = list.reduce((s, p) => s + Math.max(0, p.balance), 0)
  const youOwe = list.reduce((s, p) => s + Math.max(0, -p.balance), 0)

  async function remove(t: Txn) {
    const undo = await deleteTxn(t)
    toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => void undo() } })
  }

  const status = (balance: number) =>
    balance === 0
      ? <span className="text-muted">Settled</span>
      : <span className={balance > 0 ? 'text-ok' : 'text-warn'}>{balance > 0 ? 'owes you' : 'you owe'} <b className="tabular-nums">{money(balance)}</b></span>

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={open ? () => setOpenName(null) : onBack} />
        <h1 className="min-w-0 truncate font-display text-4xl">{open ? open.name : <>Who owes <em className="text-accent">what</em></>}</h1>
      </div>

      {open ? (
        <>
          <div className="hero-glow rounded-3xl p-4 text-center text-lg">{status(open.balance)}</div>
          <Button onClick={() => setSettling(true)}>{open.balance ? 'Settle up' : 'Record a payment'}</Button>
          <ul className="space-y-1.5">
            {open.txns.map((t) => <TxnRow key={t.id} txn={t} onEdit={() => onEdit(t)} onDelete={() => void remove(t)} />)}
          </ul>
          {settling && <SettleSheet person={open.name} onClose={() => setSettling(false)} />}
        </>
      ) : !list.length ? (
        <p className="py-10 text-center text-sm text-muted">
          When you pay for someone, or they pay for you, open “Account, merchant, note, date…” while adding and choose who.
        </p>
      ) : (
        <>
          <dl className="hero-glow grid grid-cols-2 divide-x divide-line rounded-3xl p-4 text-center">
            {([['Owed to you', owedToYou], ['You owe', youOwe]] as const).map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="eyebrow">{label}</dt>
                <dd className="font-display text-3xl">{money(value)}</dd>
              </div>
            ))}
          </dl>
          <ul className="space-y-1.5">
            {list.map((p) => (
              <li key={p.name}>
                <button type="button" onClick={() => setOpenName(p.name.toLowerCase())} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 text-left">
                  <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-surface2 font-display text-2xl text-accent">{p.name[0].toUpperCase()}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <span className="text-sm">{status(p.balance)}</span>
                  <ChevronRight size={18} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
