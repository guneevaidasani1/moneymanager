import { List, Menu, PieChart, Plus, Wallet } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { AddSheet } from './components/AddSheet'
import { LockScreen } from './components/LockScreen'
import { SettleSheet } from './components/SettleSheet'
import { ToastProvider, useToast } from './components/ui'
import { DataContext, useData, useLoadData } from './data'
import { clearDemo, loadDemo, runRecurring } from './db/repo'
import type { Txn, TxnType } from './db/types'
import { formatMoney, setHideAmounts } from './lib/money'
import { Accounts } from './screens/Accounts'
import { Budgets } from './screens/Budgets'
import { Categories } from './screens/Categories'
import { Charts } from './screens/Charts'
import { Home } from './screens/Home'
import { Import } from './screens/Import'
import { More, type Page } from './screens/More'
import { Owed } from './screens/Owed'
import { Recurring } from './screens/Recurring'
import { Settings } from './screens/Settings'
import { Transactions } from './screens/Transactions'
import { Trips } from './screens/Trips'

const TABS = [
  { id: 'home', label: 'Home', Icon: PieChart },
  { id: 'transactions', label: 'Activity', Icon: List },
  { id: 'accounts', label: 'Accounts', Icon: Wallet },
  { id: 'more', label: 'More', Icon: Menu },
] as const

type Tab = (typeof TABS)[number]['id']

/** Adds any automatic payments that are due, on opening and on coming back to the app. */
function RecurringRunner() {
  const toast = useToast()
  const { accountById } = useData()
  const accounts = useRef(accountById)
  accounts.current = accountById
  useEffect(() => {
    const run = async () => {
      if (document.visibilityState === 'hidden') return
      const added = await runRecurring()
      if (!added.length) return
      const names = added.slice(0, 3).map((t) => `${t.note} ${formatMoney(t.amount, accounts.current.get(t.accountId)?.currency)}`).join(', ')
      toast({ message: `Added ${added.length} regular ${added.length === 1 ? 'payment' : 'payments'}: ${names}` })
    }
    void run()
    document.addEventListener('visibilitychange', run)
    return () => document.removeEventListener('visibilitychange', run)
  }, [toast])
  return null
}

/** Offline support. A new version waits for you to tap, so it never reloads mid-entry. */
function UpdatePrompt() {
  const toast = useToast()
  useEffect(() => {
    const update = registerSW({
      onNeedRefresh: () => toast({ message: 'A new version is ready', sticky: true, action: { label: 'Reload', run: () => void update(true) } }),
      onRegisteredSW: (_url, registration) => {
        // A Home Screen app can stay open for days, so look again on returning to it.
        document.addEventListener('visibilitychange', () => void (document.visibilityState === 'visible' && registration?.update().catch(() => {})))
      },
    })
  }, [toast])
  return null
}

/** How long the app can be out of sight before it locks again. */
const RELOCK_MS = 60_000

/** Locked on opening, and after being away, whenever a PIN is set. */
function useLock(ready: boolean, hasPin: boolean) {
  // Decided once, when the data first arrives: setting a PIN doesn't lock you out mid-use.
  const [locked, setLocked] = useState<boolean | null>(null)
  if (ready && locked === null) setLocked(hasPin)
  useEffect(() => {
    let hiddenAt = 0
    const onChange = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hasPin && hiddenAt && Date.now() - hiddenAt > RELOCK_MS) setLocked(true)
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [hasPin])
  return { locked: hasPin && locked !== false, unlock: () => setLocked(false) }
}

export default function App() {
  const data = useLoadData()
  const [tab, setTab] = useState<Tab>('home')
  const [page, setPage] = useState<Page | null>(null)
  const [sheet, setSheet] = useState<{ txn?: Txn; type?: TxnType } | null>(null)
  const [searching, setSearching] = useState(false)
  const { locked, unlock } = useLock(!!data, !!data?.settings.pin)
  // Set before anything below renders a figure.
  setHideAmounts(!!data?.settings.hideAmounts)
  const theme = data?.settings.theme
  const needsDemo = data ? !data.settings.demoOffered : false

  useEffect(() => {
    if (!theme) return
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b0b0c' : '#ffffff')
  }, [theme])

  // First run only: show the app with sample data.
  useEffect(() => {
    if (needsDemo) void loadDemo()
  }, [needsDemo])

  useEffect(() => {
    window.scrollTo(0, 0)
    // Ask the browser not to evict the database when storage runs low.
    void navigator.storage?.persist?.()
  }, [tab, page])

  if (!data) return <p className="p-8 text-center text-muted">Loading…</p>

  const hasDemo = data.txns.some((t) => t.isDemo) || data.accounts.some((a) => a.isDemo)
  const navButton = ({ id, label, Icon }: (typeof TABS)[number]) => (
    <button
      key={id}
      type="button"
      aria-current={tab === id ? 'page' : undefined}
      onClick={() => {
        setTab(id)
        setPage(null)
        setSearching(false)
      }}
      className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === id ? 'text-accent' : 'text-muted'}`}
    >
      <Icon size={22} />
      {label}
    </button>
  )

  return (
    <DataContext.Provider value={data}>
      <ToastProvider muted={locked}>
        <RecurringRunner />
        <UpdatePrompt />
        {locked && <LockScreen pin={data.settings.pin!} onUnlock={unlock} />}
        <div inert={locked}>
        <main className="mx-auto min-h-dvh max-w-lg pb-[calc(env(safe-area-inset-bottom)+110px)]">
          {tab === 'transactions' && <Transactions startSearching={searching} onEdit={(txn) => setSheet({ txn })} />}
          {tab === 'accounts' && <Accounts onTransfer={() => setSheet({ type: 'transfer' })} />}
          {tab === 'home' && (
            <Home
              onEdit={(txn) => setSheet({ txn })}
              onOpen={(next) => { setTab('more'); setPage(next) }}
              onAdd={() => setSheet({})}
              onSearch={() => { setSearching(true); setTab('transactions') }}
            />
          )}
          {tab === 'more' && page === 'charts' && <Charts onBack={() => setPage(null)} />}
          {tab === 'more' && page === 'owed' && <Owed onBack={() => setPage(null)} onEdit={(txn) => setSheet({ txn })} />}
          {tab === 'more' && page === 'import' && <Import onBack={() => setPage(null)} onDone={() => { setTab('transactions'); setPage(null) }} />}
          {tab === 'more' && page === 'trips' && <Trips onBack={() => setPage(null)} onEdit={(txn) => setSheet({ txn })} />}
          {tab === 'more' && page === 'budgets' && <Budgets onBack={() => setPage(null)} />}
          {tab === 'more' && page === 'recurring' && <Recurring onBack={() => setPage(null)} />}
          {tab === 'more' && !page && <More onOpen={setPage} />}
          {tab === 'more' && page === 'categories' && <Categories onBack={() => setPage(null)} />}
          {tab === 'more' && page === 'settings' && <Settings onBack={() => setPage(null)} />}
          {hasDemo && page !== 'settings' && page !== 'import' && (
            <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-line px-4 py-2 text-sm">
              <span className="flex-1 text-muted">You're looking at demo data.</span>
              <button type="button" className="min-h-11 font-semibold text-accent" onClick={() => void clearDemo()}>Clear it</button>
            </div>
          )}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-lg items-center">
            {TABS.slice(0, 2).map(navButton)}
            <div className="flex flex-1 justify-center">
              <button
                type="button"
                aria-label="Add transaction"
                onClick={() => setSheet({})}
                className="-mt-6 flex size-16 items-center justify-center rounded-full bg-fill text-on-accent shadow-[0_0_28px_var(--glow)] transition active:scale-90"
              >
                <Plus size={32} />
              </button>
            </div>
            {TABS.slice(2).map(navButton)}
          </div>
        </nav>

        {sheet && (sheet.txn?.settles
          ? <SettleSheet person={sheet.txn.settles} txn={sheet.txn} onClose={() => setSheet(null)} />
          : <AddSheet initial={sheet.txn} startType={sheet.type} onClose={() => setSheet(null)} />)}
        </div>
      </ToastProvider>
    </DataContext.Provider>
  )
}
