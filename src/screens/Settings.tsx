import { useState, type ReactNode } from 'react'
import { BackupCard } from '../components/BackupCard'
import { PrivacyCard } from '../components/PrivacyCard'
import { BackButton, Button, Label, Segmented, useToast } from '../components/ui'
import { useData } from '../data'
import { db } from '../db/db'
import { clearDemo, loadDemo, updateSettings, wipeAll } from '../db/repo'
import { CURRENCIES } from '../lib/money'

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3 rounded-3xl border border-line bg-surface p-4">
    <h2 className="font-semibold">{title}</h2>
    {children}
  </section>
)

export function Settings({ onBack }: { onBack: () => void }) {
  const { settings, accounts, txns } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const hasDemo = txns.some((t) => t.isDemo) || accounts.some((a) => a.isDemo)

  async function changeCurrency(currency: string) {
    // Rates are "1 account currency = X default", so they all move with the default.
    let perNew = accounts.find((a) => a.currency === currency)?.rateToBase
    if (!perNew) {
      const answer = prompt(`Enter the exchange rate: 1 ${currency} = how many ${settings.currency}?`)
      perNew = Number(answer)
      if (!(perNew > 0)) return
    }
    await db.transaction('rw', [db.accounts, db.budgets, db.trips, db.settings], async () => {
      await db.budgets.toCollection().modify((b) => void (b.amount = Math.round(b.amount / perNew)))
      await db.trips.toCollection().modify((t) => void (t.budget &&= Math.round(t.budget / perNew)))
      for (const a of accounts) {
        const rateToBase = a.currency === currency ? 1 : Number((a.rateToBase / perNew).toPrecision(8))
        await db.accounts.update(a.id, { rateToBase })
      }
      await updateSettings({ currency })
    })
    toast({ message: 'Check the exchange rates on your accounts' })
  }

  async function run(task: () => Promise<void>, message: string) {
    setBusy(true)
    try {
      await task()
      toast({ message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="font-display text-4xl"><em className="text-accent">Settings</em></h1>
      </div>

      <Card title="Appearance">
        <Segmented label="Theme" value={settings.theme} onChange={(theme) => void updateSettings({ theme })} options={[{ value: 'dark', label: 'Black' }, { value: 'light', label: 'White' }]} />
      </Card>

      <Card title="Money and calendar">
        <Label text="Default currency">
          <select className="field" value={settings.currency} onChange={(e) => void changeCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Label>
        <div>
          <span className="mb-1 block text-xs font-medium text-muted">Week starts on</span>
          <Segmented label="Week starts on" value={settings.weekStart} onChange={(weekStart) => void updateSettings({ weekStart })} options={[{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }]} />
        </div>
        <Label text="Month starts on day (e.g. your pay day)">
          <select className="field" value={settings.monthStartDay} onChange={(e) => void updateSettings({ monthStartDay: Number(e.target.value) })}>
            {Array.from({ length: 28 }, (_, i) => (
              <option key={i} value={i + 1}>{i + 1}</option>
            ))}
          </select>
        </Label>
      </Card>

      <BackupCard />
      <PrivacyCard />

      <Card title="Data">
        <p className="text-sm text-muted">Everything is stored only on this device.</p>
        {hasDemo ? (
          <Button kind="plain" disabled={busy} onClick={() => void run(clearDemo, 'Demo data cleared')}>Clear demo data</Button>
        ) : (
          <Button kind="plain" disabled={busy} onClick={() => void run(loadDemo, 'Demo data loaded')}>Load demo data</Button>
        )}
        <Button
          kind="danger"
          disabled={busy}
          onClick={() => {
            if (confirm('Erase every account, transaction and category change on this device?') && confirm('This cannot be undone. Erase everything?'))
              void run(wipeAll, 'All data erased')
          }}
        >
          Erase all data
        </Button>
      </Card>
    </div>
  )
}
