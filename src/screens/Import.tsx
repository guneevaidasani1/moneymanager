import { CheckCircle2, FileSpreadsheet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BackButton, Button, Label, useToast } from '../components/ui'
import { useData } from '../data'
import { applyImport, undoImport, type ImportResult } from '../db/importer'
import { clearDemo } from '../db/repo'
import { NEW, planAccounts, planCategories, type AccountPlan, type CategoryPlan, type Reason } from '../lib/mapping'
import { CURRENCIES, formatMoney } from '../lib/money'
import { detectDateOrder, extractRows, FIELD_LABELS, readSheets, readTable, type DateOrder, type Field, type Table } from '../lib/sheet'

const WHY: Record<Reason, string> = {
  match: 'Same name',
  shop: 'A shop, so kept as the merchant',
  place: 'A place, so made a trip',
  keyword: 'Guessed from the name',
  dates: 'All within a few days, so made a trip',
  unsure: 'Not sure, please check',
}

async function readFile(file: File): Promise<Table[]> {
  const tables = (await readSheets(file)).map(readTable).filter((t): t is Table => !!t)
  if (!tables.length) throw new Error("That file doesn't have any rows.")
  return tables
}

export function Import({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const data = useData()
  const toast = useToast()
  const [tables, setTables] = useState<Table[]>()
  const [order, setOrder] = useState<DateOrder>('dmy')
  const [ambiguous, setAmbiguous] = useState(false)
  // Your edits, laid over the guesses.
  const [categoryEdits, setCategoryEdits] = useState<Record<string, Partial<CategoryPlan>>>({})
  const [accountEdits, setAccountEdits] = useState<Record<string, Partial<AccountPlan>>>({})
  const [dropDemo, setDropDemo] = useState(true)
  const [result, setResult] = useState<ImportResult>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const hasDemo = data.txns.some((t) => t.isDemo) || data.accounts.some((a) => a.isDemo)
  const parsed = useMemo(() => (tables ? extractRows(tables, order) : undefined), [tables, order])
  const accounts = data.accounts.filter((a) => !(dropDemo && a.isDemo))
  const categoryPlans = parsed ? planCategories(parsed.rows, data.categories).map((p) => ({ ...p, ...categoryEdits[p.key] })) : []
  const accountPlans = parsed ? planAccounts(parsed.rows, accounts, data.settings.currency).map((p) => ({ ...p, ...accountEdits[p.source] })) : []

  async function pick(file: File | undefined) {
    if (!file) return
    setError('')
    setResult(undefined)
    setBusy(true)
    try {
      const next = await readFile(file)
      const detected = detectDateOrder(next)
      setOrder(detected.order)
      setAmbiguous(!detected.certain)
      setCategoryEdits({})
      setAccountEdits({})
      setTables(next)
    } catch (e) {
      setTables(undefined)
      setError((e as Error).message || "That file couldn't be read.")
    } finally {
      setBusy(false)
    }
  }

  /** Points a field at a column, in every sheet that has a column of that name. */
  function setColumn(field: Field, sheet: number, column: number) {
    setTables(tables!.map((t, i) => {
      if (i !== sheet) return t
      const columns = { ...t.columns }
      if (column < 0) delete columns[field]
      else columns[field] = column
      return { ...t, columns }
    }))
  }

  async function run() {
    const missingRate = accountPlans.find((p) => p.target === NEW && p.currency !== data.settings.currency && !(Number(p.rate) > 0))
    if (missingRate) return setError(`Enter the exchange rate for ${missingRate.source}`)
    setError('')
    setBusy(true)
    try {
      if (dropDemo && hasDemo) await clearDemo()
      setResult(await applyImport(parsed!.rows, categoryPlans, accountPlans))
      setTables(undefined)
    } catch {
      setError('The import failed and nothing was saved.')
    } finally {
      setBusy(false)
    }
  }

  const editCategory = (key: string, patch: Partial<CategoryPlan>) => setCategoryEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }))
  const editAccount = (source: string, patch: Partial<AccountPlan>) => setAccountEdits((e) => ({ ...e, [source]: { ...e[source], ...patch } }))
  const dates = parsed?.rows.map((r) => r.date).sort() ?? []
  const unsure = categoryPlans.filter((p) => p.reason === 'unsure').length

  return (
    <div className="space-y-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="font-display text-4xl">Bring your <em className="text-accent">history</em></h1>
      </div>

      {result ? (
        <div className="hero-glow space-y-3 rounded-3xl p-5 text-center">
          <CheckCircle2 size={40} className="mx-auto text-accent" />
          <p className="font-display text-3xl">{result.added} entries imported</p>
          {result.duplicates > 0 && <p className="text-sm text-muted">{result.duplicates} were already here, so they were skipped.</p>}
          <Button onClick={onDone}>See them in Activity</Button>
          {result.added > 0 && (
            <Button kind="plain" onClick={() => void undoImport(result).then(() => { setResult(undefined); toast({ message: 'Import undone' }) })}>
              Undo this import
            </Button>
          )}
        </div>
      ) : (
        <label className="hero-glow flex cursor-pointer flex-col items-center gap-2 rounded-3xl p-6 text-center">
          <FileSpreadsheet size={32} className="text-accent" />
          <span className="font-semibold">{busy ? 'Working…' : tables ? 'Choose a different file' : 'Choose your Excel or CSV export'}</span>
          <span className="text-sm text-muted">In Money Manager, use the download button to export. Nothing leaves this device.</span>
          <input type="file" className="sr-only" accept=".xlsx,.xls,.csv,.tsv,.txt" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {parsed && tables && (
        <>
          <section className="rounded-3xl border border-line bg-surface p-4">
            <p className="eyebrow">Found in your file</p>
            <p className="font-display text-3xl">{parsed.rows.length} entries</p>
            {dates.length > 0 && <p className="text-sm text-muted">{dates[0]} to {dates.at(-1)}</p>}
            {parsed.skipped > 0 && <p className="text-sm text-muted">{parsed.skipped} rows without a date or amount will be skipped.</p>}
            {parsed.transfers > 0 && <p className="text-sm text-warn">{parsed.transfers} transfers will be skipped: the file doesn't say where the money went.</p>}
            {ambiguous && (
              <div className="mt-3">
                <Label text="Dates like 3/4/2026 mean">
                  <select className="field" value={order} onChange={(e) => setOrder(e.target.value as DateOrder)}>
                    <option value="dmy">3 April (day first)</option>
                    <option value="mdy">4 March (month first)</option>
                  </select>
                </Label>
              </div>
            )}
            <details className="mt-2" open={!parsed.rows.length}>
              <summary className="flex min-h-11 items-center text-sm font-semibold text-accent">Check which column is which</summary>
              {tables.map((t, i) => (
                <div key={t.sheet} className="mb-3 space-y-2">
                  {tables.length > 1 && <p className="text-sm font-semibold">Sheet: {t.sheet}</p>}
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(FIELD_LABELS) as Field[]).map((field) => (
                      <Label key={field} text={FIELD_LABELS[field]}>
                        <select className="field" value={t.columns[field] ?? -1} onChange={(e) => setColumn(field, i, Number(e.target.value))}>
                          <option value={-1}>Not in file</option>
                          {t.headers.map((h, c) => (
                            <option key={c} value={c}>{h}</option>
                          ))}
                        </select>
                      </Label>
                    ))}
                  </div>
                </div>
              ))}
            </details>
          </section>

          {accountPlans.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-semibold">Accounts</h2>
              {accountPlans.map((p) => (
                <div key={p.source} className="space-y-2 rounded-2xl border border-line bg-surface p-3">
                  <p className="font-semibold">{p.source} <span className="text-sm font-normal text-muted">· {p.count} entries</span></p>
                  <select aria-label={`Account for ${p.source}`} className="field" value={p.target} onChange={(e) => editAccount(p.source, { target: e.target.value })}>
                    <option value={NEW}>Create “{p.source}”</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>Add to {a.name}</option>
                    ))}
                  </select>
                  {p.target !== NEW && (
                    <Label text="Balance today (optional)">
                      <input className="field" inputMode="decimal" value={p.balance} onChange={(e) => editAccount(p.source, { balance: e.target.value })} />
                    </Label>
                  )}
                  {p.target === NEW && (
                    <div className="grid grid-cols-2 gap-2">
                      <Label text="Currency">
                        <select className="field" value={p.currency} onChange={(e) => editAccount(p.source, { currency: e.target.value })}>
                          {[...new Set([data.settings.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
                        </select>
                      </Label>
                      <Label text="Balance today (optional)">
                        <input className="field" inputMode="decimal" value={p.balance} onChange={(e) => editAccount(p.source, { balance: e.target.value })} />
                      </Label>
                      {p.currency !== data.settings.currency && (
                        <Label text={`1 ${p.currency} in ${data.settings.currency}`}>
                          <input className="field" inputMode="decimal" value={p.rate} onChange={(e) => editAccount(p.source, { rate: e.target.value })} />
                        </Label>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {categoryPlans.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Your old categories</h2>
              <p className="text-sm text-muted">
                {unsure ? `${unsure} ${unsure === 1 ? 'needs' : 'need'} a look, listed first.` : 'All matched. Change anything that looks wrong.'}
              </p>
              {categoryPlans.map((p) => (
                <div key={p.key} data-source={p.source} className={`space-y-2 rounded-2xl border bg-surface p-3 ${p.reason === 'unsure' ? 'border-warn' : 'border-line'}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="min-w-0 truncate font-semibold">{p.source}</p>
                    <p className="shrink-0 text-sm text-muted">{p.count} · {formatMoney(p.total, data.settings.currency)}</p>
                  </div>
                  <p className={`text-xs ${p.reason === 'unsure' ? 'text-warn' : 'text-muted'}`}>{p.kind === 'income' ? 'Income · ' : ''}{WHY[p.reason]}</p>
                  <select aria-label={`Category for ${p.source}`} className="field" value={p.target} onChange={(e) => editCategory(p.key, { target: e.target.value })}>
                    {data.categories.filter((c) => c.kind === p.kind && !c.parentId).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                    <option value={NEW}>Keep “{p.source}” as a category</option>
                  </select>
                  {p.kind === 'expense' && (
                    <details open={!!(p.trip || p.merchant)}>
                      <summary className="flex min-h-9 items-center text-sm text-muted">Trip or merchant</summary>
                      <div className="grid grid-cols-2 gap-2">
                        <Label text="Trip"><input className="field" value={p.trip} onChange={(e) => editCategory(p.key, { trip: e.target.value })} /></Label>
                        <Label text="Merchant"><input className="field" value={p.merchant} onChange={(e) => editCategory(p.key, { merchant: e.target.value })} /></Label>
                      </div>
                    </details>
                  )}
                </div>
              ))}
            </section>
          )}

          {hasDemo && (
            <label className="flex min-h-12 items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--fill)]" checked={dropDemo} onChange={(e) => setDropDemo(e.target.checked)} />
              Clear the demo data first
            </label>
          )}
          <Button disabled={busy || !parsed.rows.length} onClick={() => void run()}>Import {parsed.rows.length} entries</Button>
        </>
      )}
    </div>
  )
}
