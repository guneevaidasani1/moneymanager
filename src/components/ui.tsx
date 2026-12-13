import { ChevronLeft, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export function Sheet({ title, header, onClose, children, footer, tall }: {
  title: string
  header?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  tall?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      opener?.focus()
    }
  }, [])

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <div className="animate-fade absolute inset-0 bg-black/55" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`animate-sheet relative flex w-full max-w-lg flex-col rounded-t-3xl bg-surface shadow-2xl outline-none ${tall ? 'h-[calc(100dvh-env(safe-area-inset-top)-12px)]' : 'max-h-[calc(100dvh-env(safe-area-inset-top)-12px)]'}`}
      >
        <div className="flex items-center gap-2 px-4 pt-3 pb-2">
          <div className="min-w-0 flex-1">{header ?? <h2 className="text-lg font-semibold">{title}</h2>}</div>
          <IconButton label="Close" onClick={onClose}><X size={22} /></IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">{children}</div>
        <div className="px-4 pb-[max(env(safe-area-inset-bottom),12px)]">{footer}</div>
      </div>
    </div>
  )
}

export function IconButton({ label, onClick, children, active, disabled }: {
  label: string
  onClick: () => void
  children: ReactNode
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex size-11 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${active ? 'bg-fill text-on-accent' : 'text-ink hover:bg-surface2'}`}
    >
      {children}
    </button>
  )
}

export const BackButton = ({ onClick }: { onClick: () => void }) => (
  <IconButton label="Back" onClick={onClick}><ChevronLeft /></IconButton>
)

export function Segmented<T extends string | number>({ options, value, onChange, label, quiet }: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  label: string
  quiet?: boolean
}) {
  return (
    <div role="group" aria-label={label} className={`flex ${quiet ? '' : 'rounded-full border border-line bg-surface p-1'}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-full px-1 text-sm font-semibold whitespace-nowrap transition-colors ${value === o.value ? (quiet ? 'bg-surface2 text-accent' : 'bg-ink text-bg') : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-muted">{text}</span>
      {children}
    </label>
  )
}

export function Button({ children, onClick, kind = 'primary', disabled, type = 'button' }: {
  children: ReactNode
  onClick?: () => void
  kind?: 'primary' | 'plain' | 'danger'
  disabled?: boolean
  type?: 'button' | 'submit'
}) {
  const styles = { primary: 'bg-fill text-on-accent', plain: 'bg-surface2 text-ink', danger: 'bg-surface2 text-danger' }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 font-semibold transition active:scale-[0.98] ${styles[kind]}`}
    >
      {children}
    </button>
  )
}

export interface Toast {
  message: string
  /** Shown in the warning colour, e.g. a budget running out. */
  warning?: string
  action?: { label: string; run: () => void }
  /** Stays until used or replaced. */
  sticky?: boolean
  chips?: { label: string; run: () => void }[]
}

const ToastContext = createContext<(toast: Toast | null) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const [toast, setToast] = useState<(Toast & { key: number }) | null>(null)
  const show = useCallback((t: Toast | null) => setToast(t && { ...t, key: Date.now() }), [])

  useEffect(() => {
    if (!toast || toast.sticky) return
    const timer = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div inert={muted} aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-50 flex justify-center px-3">
        {toast && (
          <div key={toast.key} className="animate-fade pointer-events-auto w-full max-w-md rounded-2xl border border-line bg-surface2 p-2 pl-4 shadow-xl">
            <div className="flex min-h-11 items-center gap-2">
              <span className="min-w-0 flex-1 text-sm">
                {toast.message}
                {toast.warning && <span className="block font-semibold text-warn">{toast.warning}</span>}
              </span>
              {toast.action && (
                <button type="button" className="min-h-11 px-3 font-semibold text-accent" onClick={() => { toast.action!.run(); setToast(null) }}>
                  {toast.action.label}
                </button>
              )}
            </div>
            {toast.chips && (
              <div className="flex gap-2 overflow-x-auto pr-2 pb-1">
                {toast.chips.map((c) => (
                  <button key={c.label} type="button" className="min-h-10 shrink-0 rounded-full bg-bg px-3 text-sm" onClick={() => { c.run(); setToast(null) }}>
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
