import { Delete, Lock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { wipeAll } from '../db/repo'
import { checkPin } from '../lib/pin'

export function LockScreen({ pin, onUnlock }: { pin: { salt: string; hash: string; length: number }; onUnlock: () => void }) {
  const [typed, setTyped] = useState('')
  const [wrong, setWrong] = useState(false)

  const press = (key: string) => {
    setWrong(false)
    if (key === '⌫') return setTyped((t) => t.slice(0, -1))
    const next = typed + key
    if (next.length < pin.length) return setTyped(next)
    if (checkPin(next, pin)) return onUnlock()
    setTyped('')
    setWrong(true)
  }

  // Keyboard digits go to the lock, never to whatever is behind it.
  const handler = useRef(press)
  handler.current = press
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') return
      e.stopPropagation()
      if (/^\d$/.test(e.key)) handler.current(e.key)
      if (e.key === 'Backspace') handler.current('⌫')
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  function forgot() {
    if (
      confirm('The only way back in without your PIN is to erase everything on this device. You can then restore a backup. Continue?') &&
      confirm('Erase all data now? This cannot be undone.')
    ) void wipeAll().then(onUnlock)
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Locked" className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-bg px-8">
      <Lock size={28} className="text-accent" />
      <h1 className="font-display text-4xl">Enter your <em className="text-accent">PIN</em></h1>
      <div aria-label={`${typed.length} digits entered`} className="flex h-4 gap-3">
        {Array.from({ length: pin.length }, (_, i) => (
          <span key={i} className={`size-4 rounded-full ${i < typed.length ? 'bg-fill' : 'bg-surface2'}`} />
        ))}
      </div>
      <p role="alert" className="h-5 text-sm text-danger">{wrong ? 'Wrong PIN. Try again.' : ''}</p>
      <div className="grid w-full max-w-72 grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((key) =>
          key ? (
            <button key={key} type="button" aria-label={key === '⌫' ? 'Delete' : key} onClick={() => press(key)} className="flex h-16 items-center justify-center rounded-full bg-surface2 text-2xl active:bg-line">
              {key === '⌫' ? <Delete size={24} /> : key}
            </button>
          ) : (
            <span key="blank" />
          ),
        )}
      </div>
      <button type="button" className="min-h-11 text-sm text-muted" onClick={forgot}>Forgot your PIN?</button>
    </div>
  )
}
