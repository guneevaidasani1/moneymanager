import { Camera, ChevronDown, ChevronUp, Delete, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useData, type Data } from '../data'
import { db } from '../db/db'
import { deleteTxn, saveTxn } from '../db/repo'
import type { Kind, Template, Txn, TxnType } from '../db/types'
import { evaluate, pressKey } from '../lib/calc'
import { nowTime, todayKey } from '../lib/date'
import { newId } from '../lib/id'
import { crossings } from '../lib/budget'
import { toJpegDataUrl } from '../lib/image'
import { formatMoney, parseAmount } from '../lib/money'
import { matchMerchants, merchantIndex, mostUsed, type Pick } from '../lib/suggest'
import { CategoryIcon } from './CategoryIcon'
import { Button, Label, Segmented, Sheet, useToast, type Toast } from './ui'

const KEYS = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '.', '0', '⌫', '+']
const KEY_NAMES: Record<string, string> = { '⌫': 'Delete', '÷': 'Divide', '×': 'Multiply', '−': 'Minus', '+': 'Plus', '.': 'Decimal point' }

const lowerFirstParen = (name: string) => name.replace(/\s*\(.*\)$/, '')

export function pickName(data: Data, pick: Pick) {
  const category = data.categoryById.get(pick.categoryId)
  const sub = data.categoryById.get(pick.subcategoryId ?? '')
  return lowerFirstParen(sub?.name ?? category?.name ?? 'Uncategorised')
}

/** A toast for a freshly added entry: undo, plus one-tap subcategory if none was chosen. */
function addedToast(data: Data, txn: Txn): Toast {
  const account = data.accountById.get(txn.accountId)
  const amount = formatMoney(txn.amount, account?.currency)
  const what = txn.type === 'transfer' ? 'Transfer' : pickName(data, { categoryId: txn.categoryId!, subcategoryId: txn.subcategoryId })
  const subs = txn.subcategoryId ? [] : data.categories.filter((c) => c.parentId === txn.categoryId && !c.hidden)
  return {
    message: `Added ${amount} · ${what}`,
    action: { label: 'Undo', run: () => void deleteTxn(txn) },
    chips: subs.length
      ? subs.map((s) => ({
          label: lowerFirstParen(s.name),
          run: () => void db.transactions.update(txn.id, { subcategoryId: s.id }),
        }))
      : undefined,
  }
}

export function AddSheet({ initial, startType, onClose }: { initial?: Txn; startType?: TxnType; onClose: () => void }) {
  const data = useData()
  const { txns, categories, categoryById, accountById, settings, trips, tripById, templates } = data
  const toast = useToast()

  const accounts = data.accounts.filter((a) => !a.archived || a.id === initial?.accountId || a.id === initial?.toAccountId)
  const firstAccount = accounts.find((a) => a.id === settings.lastAccountId) ?? accounts[0]

  const [type, setType] = useState<TxnType>(initial?.type ?? startType ?? 'expense')
  const [expr, setExpr] = useState(initial ? String(initial.amount / 100) : '')
  const [accountId, setAccountId] = useState(initial?.accountId ?? firstAccount?.id ?? '')
  const [toAccountId, setToAccountId] = useState(initial?.toAccountId ?? accounts.find((a) => a.id !== firstAccount?.id)?.id ?? '')
  const [toText, setToText] = useState(initial?.toAmount ? String(initial.toAmount / 100) : '')
  const [pick, setPick] = useState<(Pick & { by: 'user' | 'merchant' }) | null>(
    initial?.categoryId ? { categoryId: initial.categoryId, subcategoryId: initial.subcategoryId, by: 'user' } : null,
  )
  const [merchant, setMerchant] = useState(initial?.merchant ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [date, setDate] = useState(initial?.date ?? todayKey())
  const [time, setTime] = useState(initial?.time ?? nowTime())
  const [tripId, setTripId] = useState(initial ? (initial.tripId ?? '') : (trips.find((t) => t.active)?.id ?? ''))
  const [owedWith, setOwedWith] = useState<'' | 'for_them' | 'for_me'>(initial?.owed?.direction ?? '')
  const [person, setPerson] = useState(initial?.owed?.person ?? '')
  // Blank means the whole amount.
  const [share, setShare] = useState(initial?.owed && initial.owed.amount !== initial.amount ? String(initial.owed.amount / 100) : '')
  const [receipt, setReceipt] = useState<string | null | undefined>(undefined)
  const [savedReceipt, setSavedReceipt] = useState<string>()
  const [asFavourite, setAsFavourite] = useState(false)
  const [details, setDetails] = useState(!!initial)
  const [padOpen, setPadOpen] = useState(!initial)
  const [showAll, setShowAll] = useState(false)
  const [editFavourites, setEditFavourites] = useState(false)
  const [error, setError] = useState('')
  const saving = useRef(false)

  useEffect(() => toast(null), [toast])

  useEffect(() => {
    if (initial?.receiptId) void db.receipts.get(initial.receiptId).then((r) => setSavedReceipt(r?.data))
  }, [initial?.receiptId])

  const kind: Kind = type === 'income' ? 'income' : 'expense'
  /** Quick mode: tapping a category saves straight away. */
  const quick = !initial && !details && type !== 'transfer'
  const amount = evaluate(expr)
  const account = accountById.get(accountId)
  const toAccount = accountById.get(toAccountId)
  const crossCurrency = type === 'transfer' && !!account && !!toAccount && account.currency !== toAccount.currency
  const suggestedTo = crossCurrency && amount ? Math.round((amount * account.rateToBase) / toAccount.rateToBase) : null

  const merchants = useMemo(() => merchantIndex(txns, kind), [txns, kind])
  const tiles = useMemo(() => mostUsed(txns, categories, kind), [txns, categories, kind])
  const visible = categories.filter((c) => c.kind === kind && !c.parentId && (!c.hidden || c.id === pick?.categoryId))
  const subs = pick ? categories.filter((c) => c.parentId === pick.categoryId && (!c.hidden || c.id === pick.subcategoryId)) : []
  const favourites = templates.filter((t) => t.type === kind)
  const known = [...new Set(txns.map((t) => t.settles ?? t.owed?.person).filter((n): n is string => !!n))]

  function changeType(next: TxnType) {
    setType(next)
    setPick(null)
    setError('')
    setShowAll(false)
  }

  function press(key: string) {
    setError('')
    setExpr((e) => pressKey(e, key))
  }

  function changeMerchant(value: string) {
    setMerchant(value)
    if (pick?.by === 'user') return
    const hit = merchants.get(value.trim().toLowerCase())
    setPick(hit ? { categoryId: hit.categoryId, subcategoryId: hit.subcategoryId, by: 'merchant' } : null)
  }

  function merchantName() {
    const typed = merchant.trim()
    if (!typed || typed === initial?.merchant) return typed || undefined
    return merchants.get(typed.toLowerCase())?.name ?? typed
  }

  function budgetWarning(txn: Txn) {
    return crossings(txns, [...txns.filter((t) => t.id !== txn.id), txn], data).join(' · ') || undefined
  }

  async function save(chosen: Pick | null = pick) {
    if (saving.current) return
    if (!amount || amount <= 0) return void (setError('Enter an amount first'), setPadOpen(true))
    if (!account) return setError('Add an account first')
    let toAmount: number | undefined
    if (type === 'transfer') {
      if (!toAccount || toAccount.id === account.id) return setError('Choose two different accounts')
      toAmount = amount
      if (crossCurrency) {
        toAmount = toText ? (parseAmount(toText) ?? 0) : (suggestedTo ?? 0)
        if (toAmount <= 0) return setError('Enter the amount received')
      }
    } else if (!chosen) return setError('Choose a category')

    let owed: Txn['owed']
    if (type === 'expense' && owedWith) {
      const name = person.trim()
      if (!name) return setError('Enter who it was')
      const part = share.trim() ? (parseAmount(share) ?? 0) : amount
      if (part <= 0 || part > amount) return setError('Their part must be more than 0 and at most the amount')
      owed = { person: known.find((n) => n.toLowerCase() === name.toLowerCase()) ?? name, direction: owedWith, amount: part }
    }

    const txn: Txn = {
      id: initial?.id ?? newId(),
      createdAt: initial?.createdAt ?? Date.now(),
      type,
      amount,
      accountId: account.id,
      date: date || todayKey(),
      time: time || nowTime(),
      // Keep fields this form doesn't edit.
      owed,
      recurringId: initial?.recurringId,
      receiptId: initial?.receiptId,
      isDemo: initial?.isDemo,
    }
    if (type === 'transfer') Object.assign(txn, { toAccountId, toAmount })
    else Object.assign(txn, { categoryId: chosen!.categoryId, subcategoryId: chosen!.subcategoryId, merchant: merchantName() })
    if (note.trim()) txn.note = note.trim()
    if (tripId && type !== 'transfer') txn.tripId = tripId

    saving.current = true
    try {
      await saveTxn(txn, receipt)
      if (asFavourite && type !== 'transfer') {
        const template: Template = {
          id: newId(),
          name: note.trim() || merchant.trim() || pickName(data, chosen!),
          type: kind,
          amount,
          accountId: account.id,
          categoryId: chosen!.categoryId,
          subcategoryId: chosen!.subcategoryId,
          merchant: merchantName(),
          note: note.trim() || undefined,
        }
        await db.templates.add(template)
      }
      toast({ ...(initial ? { message: 'Saved' } : addedToast(data, txn)), warning: budgetWarning(txn) })
      onClose()
    } catch {
      saving.current = false
      setError('Could not save. Your device storage may be full.')
    }
  }

  async function addFavourite(t: Template) {
    if (saving.current) return
    saving.current = true
    const usable = accountById.get(t.accountId)
    const txn: Txn = {
      id: newId(),
      createdAt: Date.now(),
      type: t.type,
      amount: t.amount,
      accountId: usable && !usable.archived ? usable.id : accountId,
      categoryId: t.categoryId,
      subcategoryId: t.subcategoryId,
      merchant: t.merchant,
      note: t.note,
      tripId: trips.find((trip) => trip.active)?.id,
      date: todayKey(),
      time: nowTime(),
    }
    await saveTxn(txn)
    toast({ ...addedToast(data, txn), warning: budgetWarning(txn) })
    onClose()
  }

  async function remove() {
    const undo = await deleteTxn(initial!)
    toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => void undo() } })
    onClose()
  }

  function choose(next: Pick) {
    setError('')
    setPick({ ...next, by: 'user' })
    if (quick && amount && amount > 0) void save(next)
  }

  // Hardware keyboard support for the keypad.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {})
  keyHandler.current = (e) => {
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey) return
    const map: Record<string, string> = { Backspace: '⌫', '/': '÷', '*': '×', '-': '−' }
    const key = map[e.key] ?? e.key
    if (KEYS.includes(key)) {
      e.preventDefault()
      press(key)
    } else if (e.key === 'Enter' && tag !== 'BUTTON') void save()
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const showSave = !quick || !!pick
  const receiptShown = receipt === undefined ? savedReceipt : receipt
  const hasOperator = /[+−×÷]/.test(expr)

  const accountSelect = (value: string, onChange: (v: string) => void) => (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
      ))}
    </select>
  )

  return (
    <Sheet
      tall
      title={initial ? 'Edit transaction' : 'Add transaction'}
      onClose={onClose}
      header={
        <Segmented
          label="Type"
          value={type}
          onChange={changeType}
          options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }]}
        />
      }
      footer={
        <div className="space-y-2 pt-1">
          {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
          {padOpen && (
            <div className="grid grid-cols-4 gap-1.5">
              {KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-label={KEY_NAMES[key] ?? key}
                  onClick={() => press(key)}
                  className={`flex h-12 items-center justify-center rounded-xl text-2xl select-none active:bg-line ${'÷×−+'.includes(key) ? 'text-accent' : ''} bg-surface2`}
                >
                  {key === '⌫' ? <Delete size={24} /> : key}
                </button>
              ))}
            </div>
          )}
          {showSave && <Button onClick={() => void save()}>{initial ? 'Save changes' : 'Save'}</Button>}
        </div>
      }
    >
      <button
        type="button"
        onClick={() => setPadOpen(true)}
        className="flex min-h-20 w-full flex-col items-center justify-center"
        aria-label="Amount"
      >
        <span className={`max-w-full font-display text-6xl break-all ${expr ? '' : 'text-muted'}`}>
          {hasOperator ? expr : formatMoneyTyping(expr, account?.currency)}
        </span>
        {hasOperator && amount !== null && <span className="text-sm text-accent">= {formatMoney(amount, account?.currency)}</span>}
      </button>

      {quick && !showAll && favourites.length > 0 && (
        <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
          {favourites.map((t) => (
            <button
              key={t.id}
              type="button"
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-line px-3 text-sm"
              onClick={() => (editFavourites ? void db.templates.delete(t.id) : void addFavourite(t))}
            >
              <CategoryIcon icon={categoryById.get(t.categoryId)?.icon ?? 'other'} color={categoryById.get(t.categoryId)?.color ?? '#848c9c'} size={26} />
              {t.name}
              <span className="text-muted">{formatMoney(t.amount, accountById.get(t.accountId)?.currency)}</span>
              {editFavourites && <Trash2 size={16} className="text-danger" aria-label="Remove favourite" />}
            </button>
          ))}
          <button type="button" className="min-h-11 shrink-0 px-2 text-sm text-muted" onClick={() => setEditFavourites(!editFavourites)}>
            {editFavourites ? 'Done' : 'Edit'}
          </button>
        </div>
      )}

      {quick && tripById.get(tripId) && (
        <button type="button" aria-label={`Don't tag ${tripById.get(tripId)!.name}`} onClick={() => setTripId('')} className="mb-1 flex min-h-10 items-center gap-2 rounded-full border border-fill px-3 text-sm">
          <span aria-hidden>{tripById.get(tripId)!.emoji}</span> {tripById.get(tripId)!.name} <span aria-hidden className="text-muted">×</span>
        </button>
      )}

      {type === 'transfer' ? (
        <div className="mb-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Label text="From">{accountSelect(accountId, setAccountId)}</Label>
            <Label text="To">{accountSelect(toAccountId, setToAccountId)}</Label>
          </div>
          {crossCurrency && (
            <Label text={`Amount received (${toAccount.currency})`}>
              <input
                className="field"
                inputMode="decimal"
                value={toText}
                placeholder={suggestedTo ? String(suggestedTo / 100) : ''}
                onFocus={() => setPadOpen(false)}
                onChange={(e) => setToText(e.target.value)}
              />
            </Label>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">
              {pick ? `Selected: ${pickName(data, pick)}` : quick ? 'Tap a category to save' : 'Category'}
            </span>
            <button type="button" className="min-h-11 pl-4 text-sm font-medium text-accent" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Most used' : 'All categories'}
            </button>
          </div>
          <div className={`grid gap-1 ${showAll ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {(showAll ? visible.map((c): Pick => ({ categoryId: c.id })) : tiles).map((tile) => {
              const category = categoryById.get(tile.categoryId)!
              const selected = pick?.categoryId === tile.categoryId
              return (
                <button
                  key={`${tile.categoryId}|${tile.subcategoryId ?? ''}`}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => choose(tile)}
                  className={`flex min-w-0 flex-col items-center gap-1 rounded-2xl px-1 py-2 transition active:scale-95 ${selected ? 'bg-surface2' : ''}`}
                >
                  <CategoryIcon icon={category.icon} color={category.color} selected={selected} />
                  <span className="line-clamp-2 w-full text-center text-xs leading-tight">{category.name}</span>
                </button>
              )
            })}
          </div>
          {!quick && subs.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Subcategory">
              {subs.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={pick?.subcategoryId === s.id}
                  onClick={() => setPick({ categoryId: pick!.categoryId, subcategoryId: pick?.subcategoryId === s.id ? undefined : s.id, by: 'user' })}
                  className={`min-h-10 rounded-full px-3 text-sm ${pick?.subcategoryId === s.id ? 'bg-fill text-on-accent' : 'bg-surface2'}`}
                >
                  {lowerFirstParen(s.name)}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <button
        type="button"
        aria-expanded={details}
        className="mt-2 flex min-h-11 w-full items-center justify-center gap-1 text-sm font-medium text-muted"
        onClick={() => {
          setDetails(!details)
          setPadOpen(details)
        }}
      >
        {details ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        {details ? 'Hide details' : type === 'transfer' ? 'Note, date…' : 'Account, merchant, note, date…'}
      </button>

      {details && (
        <div className="animate-fade space-y-3" onFocus={(e) => e.target.matches('input, select, textarea') && setPadOpen(false)}>
          {type !== 'transfer' && <Label text="Account">{accountSelect(accountId, setAccountId)}</Label>}
          {type !== 'transfer' && (
            <div>
              <Label text="Merchant">
                <input className="field" value={merchant} placeholder="Swiggy, Amazon, Uber…" autoComplete="off" onChange={(e) => changeMerchant(e.target.value)} />
              </Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {matchMerchants(merchants, merchant).map((m) => (
                  <button key={m.name} type="button" className="min-h-10 rounded-full bg-surface2 px-3 text-sm" onClick={() => changeMerchant(m.name)}>
                    {m.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {type === 'expense' && (
            <div className="space-y-2">
              <Label text="Money owed">
                <select className="field" value={owedWith} onChange={(e) => setOwedWith(e.target.value as typeof owedWith)}>
                  <option value="">Just me</option>
                  <option value="for_them">I paid for someone</option>
                  <option value="for_me">Someone paid for me</option>
                </select>
              </Label>
              {owedWith && (
                <>
                  <Label text="Who"><input className="field" value={person} placeholder="Name" autoComplete="off" onChange={(e) => setPerson(e.target.value)} /></Label>
                  <div className="flex flex-wrap gap-2">
                    {known.filter((n) => n.toLowerCase() !== person.trim().toLowerCase()).slice(0, 4).map((n) => (
                      <button key={n} type="button" className="min-h-10 rounded-full bg-surface2 px-3 text-sm" onClick={() => setPerson(n)}>{n}</button>
                    ))}
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Label text={owedWith === 'for_them' ? 'They owe you' : 'You owe them'}>
                        <input className="field" inputMode="decimal" value={share} placeholder="All of it" onChange={(e) => setShare(e.target.value)} />
                      </Label>
                    </div>
                    {owedWith === 'for_them' && (
                      <button type="button" className="min-h-12 rounded-full bg-surface2 px-4 text-sm font-semibold" onClick={() => amount && setShare(String(Math.round(amount / 2) / 100))}>Half</button>
                    )}
                  </div>
                  {owedWith === 'for_me' && <p className="text-xs text-muted">Make the amount at the top your share of the bill, not the whole thing.</p>}
                </>
              )}
            </div>
          )}
          <Label text="Note">
            <input className="field" value={note} onChange={(e) => setNote(e.target.value)} />
          </Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text="Date"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Label>
            <Label text="Time"><input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} /></Label>
          </div>
          {type !== 'transfer' && trips.length > 0 && (
            <Label text="Trip / event">
              <select className="field" value={tripId} onChange={(e) => setTripId(e.target.value)}>
                <option value="">None</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>
                ))}
              </select>
            </Label>
          )}
          <div className="flex items-center gap-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-surface2 px-3 text-sm">
              <Camera size={18} /> {receiptShown ? 'Replace photo' : 'Receipt photo'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) toJpegDataUrl(file).then(setReceipt, () => setError("That image couldn't be read"))
                }}
              />
            </label>
            {receiptShown && (
              <button type="button" className="min-h-11 text-sm text-danger" onClick={() => setReceipt(null)}>Remove</button>
            )}
          </div>
          {receiptShown && <img src={receiptShown} alt="Receipt" className="max-h-64 rounded-xl" />}
          {type !== 'transfer' && (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={asFavourite} onChange={(e) => setAsFavourite(e.target.checked)} />
              Save as a one-tap favourite
            </label>
          )}
          {initial && (
            <Button kind="danger" onClick={() => void remove()}><Trash2 size={18} /> Delete transaction</Button>
          )}
        </div>
      )}
    </Sheet>
  )
}

/** Shows the amount with currency symbol and grouping while keeping a typed decimal point. */
function formatMoneyTyping(expr: string, currency = 'INR') {
  const [whole, decimals] = expr.split('.')
  const base = formatMoney(Number(whole || 0) * 100, currency, true)
  return decimals === undefined ? base : `${base}.${decimals}`
}
