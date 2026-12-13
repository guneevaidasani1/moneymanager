import { useState } from 'react'
import { useData } from '../data'
import { readBackup, restoreBackup } from '../db/backup'
import { dayHeading } from '../lib/date'
import { Button, useToast } from './ui'
import { useBackup } from './useBackup'

export function BackupCard() {
  const { settings, txns } = useData()
  const toast = useToast()
  const [error, setError] = useState('')
  const backUp = useBackup()

  async function restore(file: File | undefined) {
    if (!file) return
    setError('')
    try {
      const backup = readBackup(await file.text())
      const count = backup.tables.transactions.length
      const from = new Date(backup.exportedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      if (!confirm(`Replace the ${txns.length} entries here with the ${count} in this backup from ${from}?`)) return
      const before = await restoreBackup(backup)
      toast({ message: `Restored ${count} entries`, action: { label: 'Undo', run: () => void restoreBackup(before) } })
    } catch (e) {
      setError((e as Error).message || "That file couldn't be restored.")
    }
  }

  return (
    <section className="space-y-3 rounded-3xl border border-line bg-surface p-4">
      <h2 className="font-semibold">Backup</h2>
      <p className="text-sm text-muted">
        Your only copy lives on this device. Save a backup to Files or iCloud Drive now and then. The file isn't encrypted.
      </p>
      <p className="text-sm">{settings.lastBackupAt ? `Last backup: ${dayHeading(settings.lastBackupAt)}` : 'No backup yet.'}</p>
      <Button onClick={() => void backUp()}>Save a backup</Button>
      <label className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-surface2 px-4 font-semibold">
        Restore from a backup
        <input type="file" aria-label="Backup file" className="sr-only" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  )
}
