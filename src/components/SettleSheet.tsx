import { useState } from 'react'
import { useData } from '../data'
import { deleteTxn, saveTxn } from '../db/repo'
import type { Txn } from '../db/types'
import { nowTime, todayKey } from '../lib/date'
import { newId } from '../lib/id'
import { formatMoney, parseAmount } from '../lib/money'
import { people } from '../lib/owed'
import { Button, Label, Segmented, Sheet, useToast } from './ui'

/** Records money changing hands to settle a debt. Not spending, not income. */
export function SettleSheet({ person, txn, onClose }: { person: string; txn?: Txn; onClose: () => void }) {
  const { accounts, txns, settings, accountById } = useData()
  const toast = useToast()
  const balance = people(txns, accountById).find((p) => p.name.toLowerCase() === person.toLowerCase())?.balance ?? 0
  const usable = accounts.filter((a) => !a.archived || a.id === txn?.accountId)
  const first = usable.find((a) => a.id === (txn?.accountId ?? settings.lastAccountId)) ?? usable[0]
  const inAccount = (base: number, id: string) => String(Math.round(Math.abs(base) / (accountById.get(id)?.rateToBase ?? 1)) / 100)

  const [type, setType] = useState<'income' | 'expense'>(txn ? (txn.type as 'income' | 'expense') : balance < 0 ? 'expense' : 'income')
  const [accountId, setAccount] = useState(first?.id ?? '')
  const [amount, setAmount] = useState(txn ? String(txn.amount / 100) : balance ? inAccount(balance, first?.id ?? '') : '')
  const [date, setDate] = useState(txn?.date ?? todayKey())
  const [error, setError] = useState('')

  async function save() {
    const value = parseAmount(amount)
    if (!value || value <= 0) return setError('Enter an amount')
    await saveTxn({
      id: txn?.id ?? newId(),
      createdAt: txn?.createdAt ?? Date.now(),
      type,
      amount: value,
      accountId,
      settles: person,
      date: date || todayKey(),
      time: txn?.time ?? nowTime(),
      isDemo: txn?.isDemo,
    })
    toast({ message: 'Settle up saved' })
    onClose()
  }

  async function remove() {
    const undo = await deleteTxn(txn!)
    toast({ message: 'Deleted', action: { label: 'Undo', run: () => void undo() } })
    onClose()
  }

  return (
    <Sheet title={`Settle up with ${person}`} onClose={onClose} footer={<Button onClick={() => void save()}>Save</Button>}>
      <div className="space-y-3">
        {balance !== 0 && (
          <p className="text-sm text-muted">{balance > 0 ? `${person} owes you` : `You owe ${person}`} {formatMoney(Math.abs(balance), settings.currency)}{txn ? ', counting this payment' : ''}.</p>
        )}
        <Segmented label="Who paid" value={type} onChange={setType} options={[{ value: 'income', label: 'They paid me' }, { value: 'expense', label: 'I paid them' }]} />
        <Label text="Amount"><input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Label>
        <Label text={type === 'income' ? 'Into' : 'From'}>
          <select className="field" value={accountId} onChange={(e) => setAccount(e.target.value)}>
            {usable.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Label>
        <Label text="Date"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {txn && <Button kind="danger" onClick={() => void remove()}>Delete this payment</Button>}
      </div>
    </Sheet>
  )
}
