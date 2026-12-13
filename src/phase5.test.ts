import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeBackup, readBackup, restoreBackup } from './db/backup'
import { db } from './db/db'
import { applyImport, undoImport } from './db/importer'
import { updateSettings, wipeAll } from './db/repo'
import type { Recurring, Settings, Txn } from './db/types'
import { balances } from './lib/balance'
import { keywordCategory, planAccounts, planCategories } from './lib/mapping'
import { formatMoney, setHideAmounts } from './lib/money'
import { checkPin, makePin, validPin } from './lib/pin'
import { reminders } from './lib/reminders'
import type { Row } from './lib/sheet'

const txn = (over: Partial<Txn> = {}): Txn => ({
  id: 't', type: 'expense', amount: 10000, accountId: 'acc-cash', categoryId: 'exp-food', date: '2026-12-10', time: '10:00', createdAt: 1, ...over,
})

beforeEach(wipeAll)
afterEach(() => setHideAmounts(false))

describe('backup and restore', () => {
  const tables = async () => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()])))

  it('comes back identical, keeps this PIN, and leaves the PIN out of the file', async () => {
    await db.transactions.add(txn())
    await db.receipts.add({ id: 'r', data: 'data:image/jpeg;base64,xx' })
    await updateSettings({ pin: makePin('1234'), currency: 'INR' })
    const before = await tables()
    const file = JSON.stringify(await makeBackup())
    expect(file).not.toContain(before.settings[0].pin.hash)

    await wipeAll()
    await updateSettings({ pin: makePin('9999') })
    await restoreBackup(readBackup(file))
    const after = await tables()
    expect(checkPin('9999', after.settings[0].pin)).toBe(true)
    expect(after.settings[0].demoOffered).toBe(true)
    delete after.settings[0].pin
    delete before.settings[0].pin
    expect(after).toEqual({ ...before, settings: [{ ...before.settings[0], demoOffered: true }] })
  })

  it('refuses anything that is not a sound backup, and changes nothing', async () => {
    await db.transactions.add(txn())
    const good = await makeBackup()
    const bad = [
      'hello',
      '{"app":"something-else"}',
      JSON.stringify({ ...good, schema: 999 }),
      JSON.stringify({ ...good, tables: { ...good.tables, budgets: undefined } }),
      JSON.stringify({ ...good, tables: { ...good.tables, transactions: [{ id: 'x' }] } }),
    ]
    for (const source of bad) expect(() => readBackup(source)).toThrow()
    expect(await db.transactions.count()).toBe(1)
  })
})

describe('balance today', () => {
  it('works for an account you already have, and can be undone', async () => {
    const row = (date: string): Row => ({ date, time: '12:00', type: 'expense', amount: 10000, category: 'Food', account: 'Cash', note: '' })
    const run = async (rows: Row[], balance: string) => {
      const accounts = planAccounts(rows, await db.accounts.toArray(), 'INR')
      accounts[0].balance = balance
      return applyImport(rows, planCategories(rows, await db.categories.toArray()), accounts)
    }
    const now = async () => balances(await db.accounts.toArray(), await db.transactions.toArray()).get('acc-cash')
    await run([row('2026-11-01')], '')
    const second = await run([row('2026-11-01'), row('2026-10-01')], '500')
    expect([second.added, await now()]).toEqual([1, 50000])
    await undoImport(second)
    expect(await now()).toBe(-10000)
  })
})

describe('guessing from notes', () => {
  it('tells water, scooters and food apart from bills and travel', () => {
    const guess = (s: string) => keywordCategory(s, 'expense')
    expect(['Water', 'Water bill', 'Scooter rental', 'Scooty repair', 'Burger place', 'Taco stand', 'Electricity'].map(guess))
      .toEqual(['exp-food', 'exp-bills', 'exp-transport', 'exp-transport', 'exp-food', 'exp-food', 'exp-bills'])
  })
})

describe('privacy', () => {
  it('hides amounts except where the real figure is asked for', () => {
    setHideAmounts(true)
    expect(formatMoney(123400)).toBe('₹•••')
    expect(formatMoney(123400, 'INR', true)).toBe('₹1,234')
  })
  it('checks PINs without storing them', () => {
    const saved = makePin('4821')
    expect(saved.hash).not.toContain('4821')
    expect(saved.length).toBe(4)
    expect([checkPin('4821', saved), checkPin('4822', saved)]).toEqual([true, false])
    expect(['123', '1234', '123456', '1234567', '12a4'].map(validPin)).toEqual([false, true, true, false, false])
  })
})

describe('reminders', () => {
  const at = (hour: number) => new Date(2026, 11, 13, hour)
  const settings: Settings = { id: 'app', currency: 'INR', theme: 'dark', weekStart: 1, monthStartDay: 1, demoOffered: true }
  const rent: Recurring = {
    id: 'r', name: 'Rent', frequency: 'monthly', startDate: '2026-12-15', nextDue: '2026-12-15', autoCreate: false,
    template: { type: 'expense', amount: 100, accountId: 'acc-cash' },
  }

  it('asks you to log only in the evening, on days with nothing', () => {
    const old = [txn({ date: '2026-12-10' })]
    expect(reminders(old, [], settings, at(19)).logToday).toBe(false)
    expect(reminders(old, [], settings, at(20)).logToday).toBe(true)
    expect(reminders([txn({ date: '2026-12-13' })], [], settings, at(21)).logToday).toBe(false)
    expect(reminders(old, [], { ...settings, reminderHour: -1 }, at(23)).logToday).toBe(false)
    expect(reminders([txn({ isDemo: true })], [], settings, at(23))).toEqual({ logToday: false, bills: [], backup: null })
  })
  it('shows bills in the next three days and a stale backup, until waved away', () => {
    const list = [txn({ date: '2026-12-13' })]
    expect(reminders(list, [rent], settings, at(9))).toMatchObject({ bills: [rent], backup: 'never' })
    expect(reminders(list, [{ ...rent, nextDue: '2026-12-20' }], settings, at(9)).bills).toEqual([])
    expect(reminders(list, [], { ...settings, lastBackupAt: '2026-11-30' }, at(9)).backup).toBeNull()
    expect(reminders(list, [], { ...settings, lastBackupAt: '2026-11-29' }, at(9)).backup).toBe('old')
    expect(reminders(list, [rent], { ...settings, remindersDismissed: '2026-12-13' }, at(23))).toEqual({ logToday: false, bills: [], backup: null })
  })
})
