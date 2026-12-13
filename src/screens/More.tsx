import { ChartColumn, ChevronRight, FileSpreadsheet, HandCoins, LayoutGrid, Luggage, Repeat, Settings, Target } from 'lucide-react'

export type Page = 'charts' | 'owed' | 'import' | 'trips' | 'budgets' | 'recurring' | 'categories' | 'settings'

const ITEMS = [
  { id: 'charts', label: 'Charts', hint: 'Month by month', Icon: ChartColumn },
  { id: 'owed', label: 'Who owes what', hint: 'Split bills and settle up', Icon: HandCoins },
  { id: 'trips', label: 'Trips & events', hint: 'What each one cost', Icon: Luggage },
  { id: 'budgets', label: 'Budgets', hint: 'Monthly limits', Icon: Target },
  { id: 'recurring', label: 'Regular payments', hint: 'Rent, subscriptions, EMIs', Icon: Repeat },
  { id: 'categories', label: 'Categories', hint: 'Add, remove, reorder', Icon: LayoutGrid },
  { id: 'settings', label: 'Settings', hint: 'Theme, currency, dates, data', Icon: Settings },
] as const

export function More({ onOpen }: { onOpen: (page: Page) => void }) {
  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <h1 className="mb-4 font-display text-4xl"><em className="text-accent">More</em></h1>
      <button type="button" onClick={() => onOpen('import')} className="hero-glow mb-3 flex min-h-20 w-full items-center gap-3 rounded-3xl px-4 text-left">
        <span className="flex size-11 items-center justify-center rounded-full bg-fill text-on-accent"><FileSpreadsheet size={20} /></span>
        <span className="flex-1">
          <span className="block font-semibold">Import from Money Manager</span>
          <span className="block text-[13px] text-muted">Excel or CSV export</span>
        </span>
        <ChevronRight size={20} className="text-muted" />
      </button>
      <ul className="space-y-1.5">
        {ITEMS.map(({ id, label, hint, Icon }) => (
          <li key={id}>
            <button type="button" onClick={() => onOpen(id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 text-left">
              <span className="flex size-11 items-center justify-center rounded-full bg-surface2 text-accent"><Icon size={20} /></span>
              <span className="flex-1">
                <span className="block font-semibold">{label}</span>
                <span className="block text-[13px] text-muted">{hint}</span>
              </span>
              <ChevronRight size={20} className="text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
