import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CategoryIcon, ICONS } from '../components/CategoryIcon'
import { BackButton, Button, IconButton, Label, Segmented, Sheet, useToast } from '../components/ui'
import { useData } from '../data'
import { db } from '../db/db'
import { deleteSubcategory, isCategoryUsed, mergeCategory, moveCategory, removeCategory } from '../db/repo'
import { FALLBACK_CATEGORY } from '../db/seed'
import type { Category, Kind } from '../db/types'
import { newId } from '../lib/id'

const COLORS = ['#e76624', '#00a888', '#d28e05', '#338ced', '#e24d8b', '#2f9e3f', '#9887ef', '#e04f50', '#2aa3b8', '#a98463', '#b565d9', '#5a7be0', '#c4587a', '#7c7c84']

export function Categories({ onBack }: { onBack: () => void }) {
  const { categories } = useData()
  const [kind, setKind] = useState<Kind>('expense')
  const [managing, setManaging] = useState(false)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [removing, setRemoving] = useState<Category | null>(null)
  const top = categories.filter((c) => c.kind === kind && !c.parentId)

  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center gap-1">
        <BackButton onClick={onBack} />
        <h1 className="flex-1 font-display text-4xl"><em className="text-accent">Categories</em></h1>
        <button type="button" className="min-h-11 px-2 font-semibold text-accent" onClick={() => setManaging(!managing)}>
          {managing ? 'Done' : 'Remove / reorder'}
        </button>
      </div>
      <div className="my-3">
        <Segmented label="Kind" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }]} />
      </div>

      {managing ? (
        <ul className="space-y-1.5">
          {top.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2 rounded-2xl border border-line bg-surface py-1.5 pr-1 pl-3">
              <CategoryIcon icon={c.icon} color={c.color} size={36} />
              <span className="min-w-0 flex-1 leading-tight font-medium">{c.name}</span>
              <IconButton label={`Move ${c.name} up`} disabled={i === 0} onClick={() => void moveCategory(c, -1)}><ArrowUp size={20} /></IconButton>
              <IconButton label={`Move ${c.name} down`} disabled={i === top.length - 1} onClick={() => void moveCategory(c, 1)}><ArrowDown size={20} /></IconButton>
              <IconButton label={`Remove ${c.name}`} disabled={c.id === FALLBACK_CATEGORY[kind]} onClick={() => setRemoving(c)}>
                <Trash2 size={20} className="text-danger" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid grid-cols-4 gap-x-1 gap-y-4">
          {[...top].sort((a, b) => Number(a.hidden) - Number(b.hidden)).map((c) => (
            <button key={c.id} type="button" onClick={() => setEditing(c.id)} className={`flex min-w-0 flex-col items-center gap-1.5 ${c.hidden ? 'opacity-40' : ''}`}>
              <CategoryIcon icon={c.icon} color={c.color} size={56} />
              <span className="w-full text-center text-xs leading-tight break-words">{c.name}{c.hidden && ' (hidden)'}</span>
            </button>
          ))}
          <button type="button" onClick={() => setEditing('new')} className="flex flex-col items-center gap-1.5">
            <span className="flex size-14 items-center justify-center rounded-full border-2 border-dashed border-line text-muted"><Plus /></span>
            <span className="text-xs">New</span>
          </button>
        </div>
      )}

      {editing && (editing === 'new' || categories.some((c) => c.id === editing)) && (
        <CategorySheet
          key={editing}
          id={editing}
          kind={kind}
          onSaved={setEditing}
          onRemove={(c) => { setEditing(null); setRemoving(c) }}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && <RemoveSheet category={removing} onClose={() => setRemoving(null)} />}
    </div>
  )
}

function RemoveSheet({ category, onClose }: { category: Category; onClose: () => void }) {
  const { categories, txns } = useData()
  const toast = useToast()
  const [moveTo, setMoveTo] = useState(FALLBACK_CATEGORY[category.kind])
  const count = txns.filter((t) => t.categoryId === category.id).length
  const others = categories.filter((c) => c.kind === category.kind && !c.parentId && c.id !== category.id)

  async function remove() {
    try {
      await removeCategory(category.id, moveTo)
      toast({ message: `${category.name} removed` })
      onClose()
    } catch (e) {
      toast({ message: (e as Error).message })
    }
  }

  return (
    <Sheet title={`Remove ${category.name}?`} onClose={onClose} footer={<Button kind="danger" onClick={() => void remove()}><Trash2 size={18} /> Remove category</Button>}>
      {count > 0 ? (
        <Label text={`Move its ${count} ${count === 1 ? 'entry' : 'entries'} to`}>
          <select className="field" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
            {others.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Label>
      ) : (
        <p className="text-sm text-muted">No transactions use it, so nothing else changes.</p>
      )}
    </Sheet>
  )
}

function CategorySheet({ id, kind, onSaved, onRemove, onClose }: {
  id: string
  kind: Kind
  onSaved: (id: string) => void
  onRemove: (c: Category) => void
  onClose: () => void
}) {
  const { categories, categoryById } = useData()
  const toast = useToast()
  const existing = id === 'new' ? undefined : categoryById.get(id)
  const [name, setName] = useState(existing?.name ?? '')
  const [icon, setIcon] = useState(existing?.icon ?? 'other')
  const [color, setColor] = useState(existing?.color ?? COLORS[0])
  const [essential, setEssential] = useState(existing?.essential ?? false)
  const [hidden, setHidden] = useState(existing?.hidden ?? false)
  const [newSub, setNewSub] = useState('')
  const [mergeInto, setMergeInto] = useState('')
  const [used, setUsed] = useState<boolean>()
  const [error, setError] = useState('')

  const subs = existing ? categories.filter((c) => c.parentId === existing.id) : []
  const others = categories.filter((c) => c.kind === kind && !c.parentId && c.id !== id)

  useEffect(() => {
    if (existing) void isCategoryUsed(existing.id).then(setUsed)
  }, [existing])

  async function save() {
    if (!name.trim()) return setError('Give the category a name')
    const category: Category = {
      id: existing?.id ?? newId(),
      kind,
      parentId: null,
      name: name.trim(),
      icon,
      color,
      essential,
      hidden,
      order: existing?.order ?? Math.max(-1, ...categories.filter((c) => c.kind === kind && !c.parentId).map((c) => c.order)) + 1,
    }
    await db.transaction('rw', db.categories, async () => {
      await db.categories.put(category)
      // Subcategories follow their parent's colour.
      await db.categories.where('parentId').equals(category.id).modify({ color })
    })
    if (existing) onClose()
    else {
      toast({ message: 'Category added' })
      onSaved(category.id)
    }
  }

  async function addSub() {
    const text = newSub.trim()
    if (!text || !existing) return
    await db.categories.add({
      ...existing,
      id: newId(),
      parentId: existing.id,
      name: text,
      hidden: false,
      order: Math.max(-1, ...subs.map((s) => s.order)) + 1,
    })
    setNewSub('')
  }

  async function merge() {
    const target = categoryById.get(mergeInto)
    if (!existing || !target) return
    if (!confirm(`Move everything from "${existing.name}" into "${target.name}" and remove "${existing.name}"? This can't be undone.`)) return
    onClose()
    await mergeCategory(existing.id, target.id)
    toast({ message: `Merged into ${target.name}` })
  }

  const toggle = (label: string, help: string, value: boolean, onChange: (v: boolean) => void) => (
    <label className="flex min-h-12 items-center gap-3 rounded-xl bg-surface2 px-3 py-2">
      <span className="flex-1 text-sm">{label}<span className="block text-xs text-muted">{help}</span></span>
      <input type="checkbox" className="size-6 accent-[var(--accent)]" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )

  return (
    <Sheet title={existing ? 'Edit category' : 'New category'} onClose={onClose} footer={<Button onClick={() => void save()}>Save category</Button>}>
      <div className="space-y-4">
        <div className="flex items-end gap-3">
          <CategoryIcon icon={icon} color={color} size={56} />
          <div className="flex-1"><Label text="Name"><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Label></div>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="grid grid-cols-7 gap-1" role="group" aria-label="Icon">
          {Object.entries(ICONS).map(([key, Icon]) => (
            <button key={key} type="button" aria-label={key} aria-pressed={icon === key} onClick={() => setIcon(key)} className={`flex h-11 items-center justify-center rounded-xl ${icon === key ? 'bg-fill text-on-accent' : 'text-muted'}`}>
              <Icon size={20} />
            </button>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2" role="group" aria-label="Colour">
          {COLORS.map((c, i) => (
            <button key={c} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={color === c} onClick={() => setColor(c)} className={`aspect-square rounded-full ${color === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`} style={{ background: c }} />
          ))}
        </div>
        {kind === 'expense' && toggle('Essential spending', "Doesn't break a no-spend day", essential, setEssential)}
        {toggle('Hidden', 'Not offered when adding; old entries keep it', hidden, setHidden)}

        {existing && (
          <details className="rounded-xl bg-surface2 px-3" open={subs.length > 0}>
            <summary className="flex min-h-12 items-center text-sm font-semibold">Subcategories (optional)</summary>
            <div className="space-y-2 pb-3">
              {subs.map((s, i) => (
                <div key={s.id} className="flex items-center gap-1">
                  <input
                    aria-label="Subcategory name"
                    className="field flex-1 !bg-surface"
                    defaultValue={s.name}
                    onBlur={(e) => {
                      const text = e.target.value.trim()
                      if (text) void db.categories.update(s.id, { name: text })
                      else e.target.value = s.name
                    }}
                  />
                  <IconButton label="Move up" disabled={i === 0} onClick={() => void moveCategory(s, -1)}><ArrowUp size={18} /></IconButton>
                  <IconButton label="Move down" disabled={i === subs.length - 1} onClick={() => void moveCategory(s, 1)}><ArrowDown size={18} /></IconButton>
                  <IconButton
                    label={`Delete ${s.name}`}
                    onClick={() => {
                      if (confirm(`Delete "${s.name}"? Its entries stay under ${existing.name}.`)) void deleteSubcategory(s.id)
                    }}
                  >
                    <Trash2 size={18} />
                  </IconButton>
                </div>
              ))}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void addSub() }}>
                <input className="field flex-1 !bg-surface" placeholder="Add a subcategory" value={newSub} onChange={(e) => setNewSub(e.target.value)} />
                <button type="submit" className="min-h-11 rounded-xl bg-surface px-4 font-semibold text-accent">Add</button>
              </form>
            </div>
          </details>
        )}

        {existing && used && others.length > 0 && (
          <Label text="Merge into another category">
            <div className="flex gap-2">
              <select className="field flex-1" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)}>
                <option value="">Choose…</option>
                {others.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <button type="button" disabled={!mergeInto} onClick={() => void merge()} className="min-h-11 rounded-xl bg-surface2 px-4 font-semibold text-accent">Merge</button>
            </div>
          </Label>
        )}

        {existing && existing.id !== FALLBACK_CATEGORY[kind] && (
          <Button kind="danger" onClick={() => onRemove(existing)}><Trash2 size={18} /> Remove category</Button>
        )}
      </div>
    </Sheet>
  )
}
