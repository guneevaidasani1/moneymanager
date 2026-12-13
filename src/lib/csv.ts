import type { Account, Category, Trip, Txn } from '../db/types'

/** Quotes a cell, and stops spreadsheet apps treating user text as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(txns: Txn[], accounts: Account[], categories: Category[], trips: Trip[]): string {
  const acc = new Map(accounts.map((a) => [a.id, a]))
  const cat = new Map(categories.map((c) => [c.id, c.name]))
  const trip = new Map(trips.map((t) => [t.id, t.name]))
  const header = 'date,time,type,amount,currency,account,to_account,to_amount,category,subcategory,merchant,trip,note,owed'
  const rows = txns.map((t) =>
    [
      t.date,
      t.time,
      t.type,
      (t.amount / 100).toFixed(2),
      acc.get(t.accountId)?.currency ?? '',
      csvCell(acc.get(t.accountId)?.name ?? ''),
      csvCell(acc.get(t.toAccountId ?? '')?.name ?? ''),
      t.type === 'transfer' ? ((t.toAmount ?? t.amount) / 100).toFixed(2) : '',
      csvCell(cat.get(t.categoryId ?? '') ?? ''),
      csvCell(cat.get(t.subcategoryId ?? '') ?? ''),
      csvCell(t.merchant ?? ''),
      csvCell(trip.get(t.tripId ?? '') ?? ''),
      csvCell(t.note ?? ''),
      csvCell(
        t.settles
          ? `settle up with ${t.settles}`
          : t.owed ? `${t.owed.direction === 'for_them' ? `${t.owed.person} owes me` : `I owe ${t.owed.person}`} ${(t.owed.amount / 100).toFixed(2)}` : '',
      ),
    ].join(','),
  )
  return [header, ...rows].join('\r\n')
}

/** Uses the share sheet on touch devices (reliable in an installed iOS app), else downloads. */
export async function saveFile(name: string, content: string, type: string): Promise<boolean> {
  const file = new File(type === 'text/csv' ? ['\ufeff', content] : [content], name, { type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
    } catch (e) {
      // Closing the share sheet means nothing was saved.
      if ((e as Error).name === 'AbortError') return false
      throw e
    }
    return true
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
