import { ArrowLeftRight, HandCoins, Paperclip, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useData } from '../data'
import type { Txn } from '../db/types'
import { formatMoney } from '../lib/money'
import { CategoryIcon } from './CategoryIcon'

const ACTIONS_WIDTH = 144

/** Tap to edit; swipe left for Edit and Delete. */
export function TxnRow({ txn, onEdit, onDelete }: { txn: Txn; onEdit: () => void; onDelete: () => void }) {
  const { accountById, categoryById, tripById } = useData()
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; from: number; horizontal?: boolean } | null>(null)
  const swiped = useRef(false)

  const account = accountById.get(txn.accountId)
  const category = categoryById.get(txn.categoryId ?? '')
  const sub = categoryById.get(txn.subcategoryId ?? '')
  const trip = tripById.get(txn.tripId ?? '')
  const transfer = txn.type === 'transfer'
  const categoryName = [category?.name ?? 'Uncategorised', sub?.name].filter(Boolean).join(' › ')
  const what = txn.note || txn.merchant
  const title = txn.settles
    ? (txn.type === 'income' ? `${txn.settles} paid you` : `You paid ${txn.settles}`)
    : transfer ? (what ?? 'Transfer') : (what ?? categoryName)
  const share = txn.owed && formatMoney(txn.owed.amount, account?.currency)
  const debt = txn.owed && (txn.owed.direction === 'for_them' ? `${txn.owed.person} owes ${share}` : `you owe ${txn.owed.person} ${share}`)
  const detail = txn.settles
    ? ['Settle up', account?.name].join(' · ')
    : transfer
    ? `${account?.name} → ${accountById.get(txn.toAccountId ?? '')?.name}`
    : [debt, what && categoryName, account?.name, trip?.name].filter(Boolean).join(' · ')

  function release() {
    if (start.current?.horizontal) setOffset((o) => (o < -ACTIONS_WIDTH / 3 ? -ACTIONS_WIDTH : 0))
    start.current = null
    setDragging(false)
  }

  return (
    <li className="relative overflow-hidden rounded-2xl border border-line">
      <div className={`absolute inset-y-0 right-0 flex ${offset === 0 ? 'invisible' : ''}`} style={{ width: ACTIONS_WIDTH }}>
        <button type="button" className="flex flex-1 flex-col items-center justify-center bg-surface2 text-xs" onClick={() => { setOffset(0); onEdit() }}>
          <Pencil size={20} /> Edit
        </button>
        <button type="button" className="flex flex-1 flex-col items-center justify-center bg-danger text-xs text-black" onClick={onDelete}>
          <Trash2 size={20} /> Delete
        </button>
      </div>
      <button
        type="button"
        className={`relative flex min-h-16 w-full items-center gap-3 bg-surface px-3 py-2.5 text-left select-none ${dragging ? '' : 'transition-transform'}`}
        style={{ transform: `translateX(${offset}px)`, touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          swiped.current = false
          start.current = { x: e.clientX, y: e.clientY, from: offset }
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s) return
          const dx = e.clientX - s.x
          const dy = e.clientY - s.y
          if (s.horizontal === undefined) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
            s.horizontal = Math.abs(dx) > Math.abs(dy)
            if (!s.horizontal) return
            swiped.current = true
            setDragging(true)
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          if (s.horizontal) setOffset(Math.max(-ACTIONS_WIDTH, Math.min(0, s.from + dx)))
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onClick={() => {
          if (swiped.current) return
          if (offset) setOffset(0)
          else onEdit()
        }}
      >
        {transfer || txn.settles ? (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface2">{transfer ? <ArrowLeftRight size={20} /> : <HandCoins size={20} />}</span>
        ) : (
          <CategoryIcon icon={category?.icon ?? 'other'} color={category?.color ?? '#848c9c'} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-[13px] text-muted">{detail}</span>
        </span>
        <span className={`shrink-0 text-right text-[17px] font-bold tabular-nums ${txn.settles || transfer ? 'text-muted' : txn.type === 'income' ? 'text-accent' : ''}`}>
          {txn.type === 'income' ? '+' : ''}{formatMoney(txn.amount, account?.currency)}
          {txn.receiptId && <Paperclip size={14} className="ml-auto text-muted" aria-label="Has receipt" />}
        </span>
      </button>
    </li>
  )
}
