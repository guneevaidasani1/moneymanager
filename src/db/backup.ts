/** Everything in one JSON file, and back again. */
import { saveFile } from '../lib/csv'
import { todayKey } from '../lib/date'
import { db } from './db'
import { updateSettings } from './repo'
import type { Settings } from './types'

const TABLES = ['accounts', 'categories', 'transactions', 'trips', 'budgets', 'recurring', 'templates', 'receipts', 'settings'] as const
type TableName = (typeof TABLES)[number]
type Tables = Record<TableName, Record<string, unknown>[]>

export interface Backup {
  app: 'moneymanager'
  format: 1
  schema: number
  exportedAt: string
  tables: Tables
}

export async function makeBackup(): Promise<Backup> {
  const tables = {} as Tables
  await db.transaction('r', db.tables, async () => {
    for (const name of TABLES) tables[name] = (await db.table(name).toArray()) as Tables[TableName]
  })
  // The PIN belongs to this device, not to the data.
  tables.settings = tables.settings.map(({ pin: _pin, ...rest }) => rest)
  return { app: 'moneymanager', format: 1, schema: db.verno, exportedAt: new Date().toISOString(), tables }
}

export interface PreparedBackup {
  name: string
  content: string
}

export async function prepareBackup(): Promise<PreparedBackup> {
  return { name: `moneymanager-backup-${todayKey()}.json`, content: JSON.stringify(await makeBackup()) }
}

/** Returns false if you closed the share sheet without saving. */
export async function saveBackup({ name, content }: PreparedBackup): Promise<boolean> {
  const saved = await saveFile(name, content, 'application/json')
  if (saved) await updateSettings({ lastBackupAt: todayKey() })
  return saved
}

const isText = (v: unknown) => typeof v === 'string' && v !== ''
const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** Checks the whole file before anything is touched. Throws with a readable reason. */
export function readBackup(source: string): Backup {
  let data: Backup
  try {
    data = JSON.parse(source.replace(/^﻿/, ''))
  } catch {
    throw new Error("That isn't a backup file.")
  }
  if (data?.app !== 'moneymanager' || data.format !== 1) throw new Error("That isn't a backup from this app.")
  if (data.schema > db.verno) throw new Error('That backup is from a newer version. Update the app first.')
  const damaged = new Error('That backup is damaged, so nothing was changed.')
  for (const name of TABLES) {
    const rows = data.tables?.[name]
    if (!Array.isArray(rows) || rows.some((r) => !r || !isText(r.id))) throw damaged
  }
  const { accounts, transactions, settings } = data.tables
  if (
    accounts.some((a) => !isText(a.currency) || !isNumber(a.startingBalance) || !isNumber(a.rateToBase)) ||
    transactions.some((t) => !isText(t.date) || !isNumber(t.amount) || !isText(t.accountId)) ||
    settings.length !== 1 || settings[0].id !== 'app' || !isText(settings[0].currency)
  ) throw damaged
  return data
}

/**
 * Replaces everything with the backup, keeping this device's PIN.
 * Returns what was there before, so it can be undone.
 */
export async function restoreBackup(backup: Backup): Promise<Backup> {
  const before = await makeBackup()
  await db.transaction('rw', db.tables, async () => {
    const pin = (await db.settings.get('app'))?.pin
    for (const name of TABLES) {
      await db.table(name).clear()
      await db.table(name).bulkPut(backup.tables[name])
    }
    const settings = backup.tables.settings[0] as unknown as Settings
    // Never drop sample data on top of a restore.
    await db.settings.put({ ...settings, pin, demoOffered: true })
  })
  return before
}
