import { useState } from 'react'
import { useData } from '../data'
import { updateSettings } from '../db/repo'
import { makePin, validPin } from '../lib/pin'
import { DEFAULT_REMINDER_HOUR } from '../lib/reminders'
import { Button, Label, Segmented, useToast } from './ui'

export function PrivacyCard() {
  const { settings } = useData()
  const toast = useToast()
  const [setting, setSetting] = useState(false)
  const [first, setFirst] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')

  async function save() {
    if (!validPin(first)) return setError('Use 4 to 6 digits')
    if (first !== again) return setError("Those two don't match")
    await updateSettings({ pin: makePin(first) })
    setSetting(false)
    setFirst('')
    setAgain('')
    toast({ message: 'PIN set. You will be asked for it next time.' })
  }

  const digits = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    setError('')
    set(e.target.value.replace(/\D/g, '').slice(0, 6))
  }

  return (
    <>
      <section className="space-y-3 rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Privacy</h2>
        <div>
          <span className="mb-1 block text-xs font-medium text-muted">Amounts</span>
          <Segmented label="Amounts" value={settings.hideAmounts ? 1 : 0} onChange={(v) => void updateSettings({ hideAmounts: v === 1 })} options={[{ value: 0, label: 'Shown' }, { value: 1, label: 'Hidden' }]} />
        </div>
        {settings.pin ? (
          <Button kind="plain" onClick={() => { if (confirm('Turn off the PIN?')) void updateSettings({ pin: undefined }) }}>Remove PIN</Button>
        ) : setting ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <p className="text-sm text-warn">If you forget it, the only way back in is erasing this device's data. Keep a backup.</p>
            <div className="grid grid-cols-2 gap-3">
              <Label text="New PIN"><input autoFocus type="password" inputMode="numeric" autoComplete="off" className="field" value={first} onChange={digits(setFirst)} /></Label>
              <Label text="Type it again"><input type="password" inputMode="numeric" autoComplete="off" className="field" value={again} onChange={digits(setAgain)} /></Label>
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit">Set PIN</Button>
          </form>
        ) : (
          <Button kind="plain" onClick={() => setSetting(true)}>Set a PIN</Button>
        )}
        <p className="text-xs text-muted">The PIN stops someone flicking through the app. It doesn't encrypt your data.</p>
      </section>

      <section className="space-y-3 rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Reminders</h2>
        <Label text="Remind me to log after">
          <select className="field" value={settings.reminderHour ?? DEFAULT_REMINDER_HOUR} onChange={(e) => void updateSettings({ reminderHour: Number(e.target.value) })}>
            <option value={-1}>Never</option>
            {[12, 17, 18, 19, 20, 21, 22, 23].map((h) => (
              <option key={h} value={h}>{h === 12 ? '12 noon' : `${h - 12} pm`}</option>
            ))}
          </select>
        </Label>
        <p className="text-xs text-muted">Reminders appear on Home when you open the app. iPhone web apps can't send timed notifications without a server.</p>
      </section>
    </>
  )
}
