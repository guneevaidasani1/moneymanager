/** Turns a spreadsheet of unknown layout into plain transaction rows. */

export type Cell = string | number | boolean | Date | null
export interface Sheet {
  sheet: string
  data: Cell[][]
}

export type Field = 'date' | 'time' | 'type' | 'category' | 'subcategory' | 'account' | 'toAccount' | 'amount' | 'toAmount' | 'income' | 'expense' | 'currency' | 'note' | 'details'

export const FIELD_LABELS: Record<Field, string> = {
  date: 'Date', time: 'Time', type: 'Income or expense', category: 'Category', subcategory: 'Subcategory',
  account: 'Account', toAccount: 'Transfer to', amount: 'Amount', toAmount: 'Amount received', income: 'Income amount', expense: 'Expense amount',
  currency: 'Currency', note: 'Note', details: 'Second note',
}

const HEADERS: Record<Field, string[]> = {
  date: ['date', 'dateandtime', 'datetime', 'transactiondate', 'day'],
  time: ['time'],
  type: ['type', 'incomeexpense', 'expenseincome', 'transactiontype', 'kind'],
  category: ['category', 'categories', 'categoryname'],
  subcategory: ['subcategory'],
  account: ['account', 'accountname', 'fromaccount', 'wallet', 'from', 'outgoing'],
  toAccount: ['toaccount', 'transferto', 'destination', 'to', 'incoming'],
  // Amounts in the account's own currency are preferred over converted ones.
  amount: ['amount', 'sum', 'value', 'total', 'money', 'amountinaccountcurrency', 'amountinoutgoingcurrency'],
  toAmount: ['toamount', 'amountreceived', 'amountinincomingcurrency'],
  income: ['income'],
  expense: ['expense', 'expenses'],
  currency: ['currency', 'cur', 'accountcurrency', 'outgoingcurrency'],
  note: ['note', 'notes', 'comment', 'comments', 'payee', 'remark', 'remarks', 'contents'],
  details: ['description', 'details', 'memo'],
}

export type DateOrder = 'dmy' | 'mdy'
export type Columns = Partial<Record<Field, number>>

export interface Row {
  date: string
  time: string
  type: 'expense' | 'income' | 'transfer'
  /** Minor units, always positive. */
  amount: number
  category: string
  subcategory?: string
  account: string
  toAccount?: string
  /** Amount that arrived, when a transfer changes currency. */
  toAmount?: number
  currency?: string
  note: string
}

export interface Table {
  sheet: string
  headers: string[]
  columns: Columns
  body: Cell[][]
}

const text = (c: Cell | undefined) => (c === null || c === undefined ? '' : String(c).trim())
const clean = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '')
const pad = (n: number) => String(n).padStart(2, '0')

function headerField(header: string): Field | undefined {
  const h = clean(header)
  if (!h) return undefined
  const fields = Object.keys(HEADERS) as Field[]
  return fields.find((f) => HEADERS[f].includes(h))
    // "Amount in account currency", "Transaction note" and the like.
    ?? fields.find((f) => HEADERS[f].some((name) => name.length > 3 && h.includes(name)))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function ymd(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  const check = new Date(Date.UTC(y, m - 1, d))
  if (y < 1990 || y > 2100 || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Reads a date cell in whatever form it arrives. */
export function parseDate(cell: Cell | undefined, order: DateOrder): { date: string; time?: string } | null {
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return null
    // Spreadsheet dates have no zone; the reader stores them as UTC.
    const date = ymd(cell.getUTCFullYear(), cell.getUTCMonth() + 1, cell.getUTCDate())
    const time = cell.getUTCHours() || cell.getUTCMinutes() ? `${pad(cell.getUTCHours())}:${pad(cell.getUTCMinutes())}` : undefined
    return date ? { date, time } : null
  }
  if (typeof cell === 'number') {
    // Excel counts days from 30 Dec 1899.
    return cell > 30000 && cell < 80000 ? parseDate(new Date(Math.round((cell - 25569) * 86_400_000)), order) : null
  }
  const s = text(cell)
  const time = parseTime(s)
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  let date = m ? ymd(+m[1], +m[2], +m[3]) : null
  if (!m && (m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) {
    date = order === 'dmy' ? ymd(+m[3], +m[2], +m[1]) : ymd(+m[3], +m[1], +m[2])
  }
  if (!date) {
    const words = s.toLowerCase()
    const named = words.match(/\b(\d{1,2})[\s-]+([a-z]{3,})\.?,?[\s-]+(\d{2,4})/)
    const named2 = words.match(/\b([a-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/)
    if (named) date = ymd(+named[3], MONTHS.indexOf(named[2].slice(0, 3)) + 1, +named[1])
    else if (named2) date = ymd(+named2[3], MONTHS.indexOf(named2[1].slice(0, 3)) + 1, +named2[2])
  }
  return date ? { date, time } : null
}

export function parseTime(cell: Cell | undefined): string | undefined {
  if (cell instanceof Date) return `${pad(cell.getUTCHours())}:${pad(cell.getUTCMinutes())}`
  if (typeof cell === 'number' && cell >= 0 && cell < 1) {
    const minutes = Math.round(cell * 1440)
    return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`
  }
  const m = text(cell).match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?/i)
  if (!m) return undefined
  let hour = +m[1]
  if (m[3]) hour = (hour % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0)
  return hour < 24 && +m[2] < 60 ? `${pad(hour)}:${m[2]}` : undefined
}

/** Signed minor units from "₹1,133", "-55.55", "(20)" or "1.234,50". */
export function parseMoney(cell: Cell | undefined): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? Math.round(cell * 100) : null
  let s = text(cell).replace(/−/g, '-')
  const negative = s.includes('-') || /^\(.*\)$/.test(s)
  s = s.replace(/^[^\d.,]+|[^\d]+$/g, '').replace(/[\s']/g, '')
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else s = s.replace(/,/g, '')
  if (!/^\d*\.?\d+$/.test(s)) return null
  return Math.round(Number(s) * 100) * (negative ? -1 : 1)
}

/** Comma, semicolon or tab separated text. */
export function parseCsv(source: string): Cell[][] {
  const body = source.replace(/^﻿/, '')
  const first = body.slice(0, body.indexOf('\n') + 1 || body.length)
  const delimiter = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (body[i + 1] === '"') { value += '"'; i++ }
      else quoted = false
    } else if (c === '"' && !value) quoted = true
    else if (c === delimiter) { row.push(value); value = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i++
      row.push(value)
      rows.push(row)
      row = []
      value = ''
    } else value += c
  }
  if (value || row.length) rows.push([...row, value])
  return rows.filter((r) => r.some((v) => v.trim()))
}

/** Finds the header row and what each column holds. */
export function readTable({ sheet, data }: Sheet): Table | null {
  let headerRow = -1
  let best = 1
  data.slice(0, 20).forEach((row, i) => {
    const found = new Set(row.map((c) => headerField(text(c))).filter(Boolean)).size
    if (found > best) { best = found; headerRow = i }
  })
  const body = data.slice(headerRow + 1).filter((r) => r.some((c) => text(c)))
  if (!body.length) return null
  const width = Math.max(...data.map((r) => r.length))
  const headers = Array.from({ length: width }, (_, i) => (headerRow >= 0 ? text(data[headerRow][i]) : '') || `Column ${i + 1}`)

  const columns: Columns = {}
  if (headerRow >= 0) {
    headers.forEach((h, i) => {
      const field = headerField(h)
      // An exact name beats an earlier partial one.
      if (field && (columns[field] === undefined || HEADERS[field].includes(clean(h)) && !HEADERS[field].includes(clean(headers[columns[field]!])))) columns[field] = i
    })
  }
  // No usable header: go by what the cells look like.
  const sample = body.slice(0, 50)
  const used = () => new Set(Object.values(columns))
  const share = (i: number, test: (c: Cell | undefined) => boolean) => sample.filter((r) => test(r[i])).length / sample.length
  const find = (test: (c: Cell | undefined) => boolean) => headers.findIndex((_, i) => !used().has(i) && share(i, test) > 0.8)
  if (columns.date === undefined) {
    const i = find((c) => !!(parseDate(c, 'dmy') ?? parseDate(c, 'mdy')))
    if (i >= 0) columns.date = i
  }
  if (columns.amount === undefined && columns.expense === undefined && columns.income === undefined) {
    const i = find((c) => parseMoney(c) !== null && !(c instanceof Date))
    if (i >= 0) columns.amount = i
  }
  return { sheet, headers, columns, body }
}

/** Works out day-first or month-first from the values; `certain` is false if they fit both. */
export function detectDateOrder(tables: Table[]): { order: DateOrder; certain: boolean } {
  let sawSlashed = false
  for (const t of tables) {
    for (const row of t.body) {
      const m = text(row[t.columns.date ?? -1]).match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/)
      if (!m) continue
      if (+m[1] > 12) return { order: 'dmy', certain: true }
      if (+m[2] > 12) return { order: 'mdy', certain: true }
      sawSlashed = true
    }
  }
  return { order: 'dmy', certain: !sawSlashed }
}

const INCOME_WORDS = /salary|freelance|interest|dividend|cashback|refund|reimburs|winnings|paycheck|deposit/i

export function extractRows(tables: Table[], order: DateOrder): { rows: Row[]; skipped: number; transfers: number } {
  const rows: Row[] = []
  let skipped = 0
  /** Transfers with nowhere to go. */
  let transfers = 0
  for (const t of tables) {
    const c = t.columns
    const signed = c.amount !== undefined && t.body.some((r) => (parseMoney(r[c.amount!]) ?? 0) < 0)
    for (const r of t.body) {
      const get = (field: Field) => (c[field] === undefined ? undefined : r[c[field]!])
      const when = parseDate(get('date'), order)
      let raw = parseMoney(get('amount'))
      const income = parseMoney(get('income'))
      const expense = parseMoney(get('expense'))
      let type: Row['type'] | undefined
      if (!raw && income) { raw = income; type = 'income' }
      else if (!raw && expense) { raw = expense; type = 'expense' }
      // Totals and blank lines have no date or no amount.
      if (!when || !raw) { skipped++; continue }

      const main = text(get('category'))
      const sub = text(get('subcategory'))
      const category = main || sub
      const label = text(get('type')).toLowerCase()
      const hint = `${label} ${t.sheet}`.toLowerCase()
      if (/transfer/.test(label) || /^transfers?$/i.test(t.sheet)) type = 'transfer'
      else if (/inc|credit|earn/.test(label)) type = 'income'
      else if (/exp|debit|spen/.test(label)) type = 'expense'
      else if (!type && /income/.test(hint) && !/expense/.test(hint)) type = 'income'
      else if (!type && /expense/.test(hint) && !/income/.test(hint)) type = 'expense'
      else if (!type && signed) type = raw < 0 ? 'expense' : 'income'
      type ??= INCOME_WORDS.test(category) ? 'income' : 'expense'

      // Some apps put a transfer's destination in the category column.
      const toAccount = text(get('toAccount')) || (/transfer.*out/.test(label) ? category : '') || undefined
      // The matching "in" row of a pair is already covered by the "out" row.
      if (type === 'transfer' && /transfer.*in\b/.test(label)) continue
      if (type === 'transfer' && !toAccount) { transfers++; continue }
      rows.push({
        date: when.date,
        time: parseTime(get('time')) ?? when.time ?? '12:00',
        type,
        amount: Math.abs(raw),
        category: type === 'transfer' ? '' : category,
        subcategory: type !== 'transfer' && main && sub ? sub : undefined,
        account: text(get('account')) || 'Imported',
        toAccount: type === 'transfer' ? toAccount : undefined,
        toAmount: type === 'transfer' ? Math.abs(parseMoney(get('toAmount')) ?? raw) : undefined,
        currency: text(get('currency')).toUpperCase() || undefined,
        note: [...new Set([text(get('note')), text(get('details'))].filter(Boolean))].join(' · '),
      })
    }
  }
  return { rows, skipped, transfers }
}

/** Old web-style ".xls" exports are really an HTML table. */
function htmlSheets(source: string): Sheet[] {
  const doc = new DOMParser().parseFromString(source, 'text/html')
  return [...doc.querySelectorAll('table')].map((table, i) => ({
    sheet: table.caption?.textContent?.trim() || `Table ${i + 1}`,
    data: [...table.rows].map((row) => [...row.cells].map((cell) => cell.textContent?.trim() ?? '')),
  }))
}

/** Reads a file by what is inside it, since the extension often lies. */
export async function readSheets(file: File): Promise<Sheet[]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const { default: readExcel } = await import('read-excel-file/browser')
    return readExcel(file)
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new Error('This is the old Excel format, which I can\'t read. Open it in Excel or Google Sheets and save it as .xlsx or .csv.')
  }
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  const source = new TextDecoder(encoding).decode(bytes).replace(/^\ufeff/, '')
  if (/^\s*</.test(source)) return htmlSheets(source)
  return [{ sheet: file.name, data: parseCsv(source) }]
}
