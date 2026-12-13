import { useState } from 'react'
import { BudgetBar } from '../components/BudgetBar'
import { CategoryIcon } from '../components/CategoryIcon'
import { BackButton, Button, Label, Sheet } from '../components/ui'
import { useData } from '../data'
import { setBudget } from '../db/repo'
import { budgetProgress } from '../lib/budget'
import { periodLabel, periodRange, todayKey } from '../lib/date'
import { parseAmount } from '../lib/money'

export function Budgets({ onBack }: { onBack: () => void }) {
  const data = useData()
  const { categories, settings, txns } = data
  const [editing, setEditing] = useState<{ categoryId?: string } | null>(null)
  const progress = budgetProgress(txns, data)
  const byCategory = new Map(progress.map((p) => [p.budget.categoryId, p]))
  const month = periodLabel('month', periodRange('month', todayKey(), settings), settings)
  const spendable = categories.filter((c) => c.kind === 'expense' && !c.parentId && (!c.hidden || byCategory.has(c.id)))
  const overall = byCategory.get(undefined)
  const withBudget = progress.filter((p) => p.budget.categoryId)
  const without = spendable.filter((c) => !byCategory.has(c.id))

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="font-display text-4xl"><em className="text-accent">Budgets</em></h1>
      </div>
      <p className="eyebrow">{month}</p>

      <button type="button" onClick={() => setEditing({})} className="hero-glow block w-full rounded-3xl p-4 text-left">
        {overall ? (
          <BudgetBar name="Whole month" spent={overall.spent} limit={overall.budget.amount} level={overall.level} currency={settings.currency} />
        ) : (
          <span className="block text-center font-semibold text-accent">Set a monthly budget</span>
        )}
      </button>

      <ul className="space-y-1.5">
        {withBudget.map((p) => (
          <li key={p.budget.id}>
            <button type="button" onClick={() => setEditing({ categoryId: p.budget.categoryId })} className="block w-full rounded-2xl border border-line bg-surface p-3 text-left">
              <BudgetBar name={p.name} spent={p.spent} limit={p.budget.amount} level={p.level} currency={settings.currency} />
            </button>
          </li>
        ))}
      </ul>

      {without.length > 0 && (
        <>
          <h2 className="pt-2 font-semibold">Add a category budget</h2>
          <div className="grid grid-cols-4 gap-x-1 gap-y-3">
            {without.map((c) => (
              <button key={c.id} type="button" onClick={() => setEditing({ categoryId: c.id })} className="flex min-w-0 flex-col items-center gap-1">
                <CategoryIcon icon={c.icon} color={c.color} />
                <span className="w-full text-center text-xs leading-tight break-words">{c.name}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {editing && <BudgetSheet categoryId={editing.categoryId} onClose={() => setEditing(null)} />}
    </div>
  )
}

function BudgetSheet({ categoryId, onClose }: { categoryId?: string; onClose: () => void }) {
  const { budgets, categoryById, settings } = useData()
  const current = budgets.find((b) => b.categoryId === categoryId)
  const [text, setText] = useState(current ? String(current.amount / 100) : '')
  const [error, setError] = useState('')
  const name = categoryId ? categoryById.get(categoryId)?.name : 'Whole month'

  async function save(amount: number | null) {
    if (amount === null || amount < 0) return setError('Enter an amount')
    await setBudget(categoryId, amount)
    onClose()
  }

  return (
    <Sheet title={`${name} budget`} onClose={onClose} footer={<Button onClick={() => void save(parseAmount(text))}>Save budget</Button>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(parseAmount(text)) }}>
        <Label text={`Monthly limit (${settings.currency})`}>
          <input autoFocus className="field" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
        </Label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {current && <Button kind="danger" onClick={() => void save(0)}>Remove budget</Button>}
      </form>
    </Sheet>
  )
}
