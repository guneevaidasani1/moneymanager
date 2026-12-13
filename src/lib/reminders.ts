/** In-app reminders. iPhone web apps can't schedule notifications without a server. */
import type { Recurring, Settings, Txn } from '../db/types'
import { addDays, fromKey, toKey } from './date'

export const DEFAULT_REMINDER_HOUR = 20
const BACKUP_EVERY_DAYS = 14
const BILLS_AHEAD_DAYS = 3

export interface Reminders {
  logToday: boolean
  /** Due in the next few days. Anything already due has its own card. */
  bills: Recurring[]
  /** 'never' if there is no backup at all. */
  backup: 'never' | 'old' | null
}

export function reminders(txns: Txn[], recurring: Recurring[], settings: Settings, now: Date): Reminders {
  const today = toKey(now)
  const none: Reminders = { logToday: false, bills: [], backup: null }
  if (settings.remindersDismissed === today) return none
  const mine = txns.filter((t) => !t.isDemo)
  const hour = settings.reminderHour ?? DEFAULT_REMINDER_HOUR
  const until = addDays(today, BILLS_AHEAD_DAYS)
  const last = settings.lastBackupAt
  const age = last ? Math.round((fromKey(today).getTime() - fromKey(last).getTime()) / 86_400_000) : null
  return {
    logToday: hour >= 0 && now.getHours() >= hour && mine.length > 0 && !mine.some((t) => t.date === today && !t.recurringId),
    bills: recurring.filter((r) => !r.isDemo && r.nextDue > today && r.nextDue <= until).sort((a, b) => a.nextDue.localeCompare(b.nextDue)),
    backup: !mine.length ? null : age === null ? 'never' : age >= BACKUP_EVERY_DAYS ? 'old' : null,
  }
}
