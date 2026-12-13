import { Bell, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useData } from '../data'
import { updateSettings } from '../db/repo'
import { todayKey } from '../lib/date'
import { formatMoney } from '../lib/money'
import { reminders } from '../lib/reminders'
import type { Page } from '../screens/More'
import { IconButton } from './ui'
import { useBackup } from './useBackup'

/** The time now, refreshed every minute and on coming back to the app. */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const timer = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

export function ReminderCard({ onAdd, onOpen }: { onAdd: () => void; onOpen: (page: Page) => void }) {
  const { txns, recurring, settings, accountById } = useData()
  const backUp = useBackup()
  const { logToday, bills, backup } = reminders(txns, recurring, settings, useNow())
  if (!logToday && !bills.length && !backup) return null

  const action = 'min-h-11 shrink-0 rounded-full bg-surface2 px-4 text-sm font-semibold'

  return (
    <section aria-label="Reminders" className="space-y-2 rounded-3xl border border-line bg-surface p-3">
      <div className="flex items-center gap-2">
        <Bell size={16} className="ml-1 text-accent" />
        <p className="eyebrow flex-1">Reminders</p>
        <IconButton label="Hide reminders for today" onClick={() => void updateSettings({ remindersDismissed: todayKey() })}><X size={18} /></IconButton>
      </div>
      {logToday && (
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm">Nothing logged today yet.</span>
          <button type="button" className={action} onClick={onAdd}>Add</button>
        </div>
      )}
      {bills.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen('recurring')} className="block min-h-11 w-full text-left text-sm">
          <b>{r.name}</b> {formatMoney(r.template.amount, accountById.get(r.template.accountId)?.currency)} is due {r.nextDue.split('-').reverse().join('/')}.
        </button>
      ))}
      {backup && (
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm">{backup === 'never' ? "You haven't backed up yet." : 'Your last backup is over two weeks old.'}</span>
          <button type="button" className={action} onClick={() => void backUp()}>Back up</button>
        </div>
      )}
    </section>
  )
}
