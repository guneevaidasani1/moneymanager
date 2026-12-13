import { useData } from '../data'
import { settleRecurring } from '../db/repo'
import { crossings } from '../lib/budget'
import { todayKey } from '../lib/date'
import { formatMoney } from '../lib/money'
import { useToast } from './ui'

/** "Ask me" payments that have fallen due, with Add and Skip. */
export function DueCard() {
  const data = useData()
  const toast = useToast()
  const today = todayKey()
  const due = data.recurring.filter((r) => !r.autoCreate && r.nextDue <= today).sort((a, b) => a.nextDue.localeCompare(b.nextDue))
  if (!due.length) return null

  async function settle(id: string, date: string, add: boolean) {
    const txn = await settleRecurring(id, date, add)
    if (txn) {
      const warning = crossings(data.txns, [...data.txns, txn], data).join(' · ')
      toast({ message: 'Payment added', warning: warning || undefined })
    } else if (!add) toast({ message: 'Skipped this time' })
  }

  return (
    <section aria-label="Payments due" className="space-y-2 rounded-3xl border border-fill bg-surface p-3">
      <p className="eyebrow">Due now</p>
      {due.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{r.name}</span>
            <span className="block text-[13px] text-muted"><span className="font-semibold text-ink">{formatMoney(r.template.amount, data.accountById.get(r.template.accountId)?.currency)}</span> · {r.nextDue === today ? 'today' : r.nextDue.split('-').reverse().join('/')}</span>
          </span>
          <button type="button" className="min-h-11 rounded-full bg-surface2 px-4 text-sm font-semibold" onClick={() => void settle(r.id, r.nextDue, false)}>Skip</button>
          <button type="button" className="min-h-11 rounded-full bg-fill px-4 text-sm font-semibold text-on-accent" onClick={() => void settle(r.id, r.nextDue, true)}>Add</button>
        </div>
      ))}
    </section>
  )
}
