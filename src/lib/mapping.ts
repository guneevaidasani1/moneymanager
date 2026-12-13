/** Guesses where each old category and account belongs. */
import type { Account, AccountType, Category, Kind } from '../db/types'
import { fromKey } from './date'
import { CURRENCIES } from './money'
import type { Row } from './sheet'

export type Reason = 'match' | 'shop' | 'place' | 'keyword' | 'dates' | 'unsure'

export const NEW = 'new'

export interface CategoryPlan {
  key: string
  kind: Kind
  source: string
  count: number
  total: number
  /** A category id, or NEW to keep the old name as its own category. */
  target: string
  trip: string
  merchant: string
  reason: Reason
}

export interface AccountPlan {
  source: string
  count: number
  /** An account id, or NEW. */
  target: string
  type: AccountType
  currency: string
  /** Typed by the user: the balance today, and the rate for a foreign account. */
  balance: string
  rate: string
}

const SHOPS: Record<string, [name: string, category: string]> = {
  instamart: ['Instamart', 'exp-groceries'], blinkit: ['Blinkit', 'exp-groceries'], zepto: ['Zepto', 'exp-groceries'],
  bigbasket: ['BigBasket', 'exp-groceries'], swiggy: ['Swiggy', 'exp-food'], zomato: ['Zomato', 'exp-food'],
  amazon: ['Amazon', 'exp-shopping'], flipkart: ['Flipkart', 'exp-shopping'], myntra: ['Myntra', 'exp-shopping'],
  ajio: ['Ajio', 'exp-shopping'], uber: ['Uber', 'exp-transport'], ola: ['Ola', 'exp-transport'],
  rapido: ['Rapido', 'exp-transport'], netflix: ['Netflix', 'exp-subs'], spotify: ['Spotify', 'exp-subs'],
  hotstar: ['Hotstar', 'exp-subs'], youtube: ['YouTube', 'exp-subs'], airtel: ['Airtel', 'exp-bills'],
  jio: ['Jio', 'exp-bills'], bookmyshow: ['BookMyShow', 'exp-fun'],
}

const PLACES = [
  'coorg', 'mumbai', 'hyderabad', 'goa', 'delhi', 'bangalore', 'bengaluru', 'chennai', 'pune', 'kolkata', 'jaipur',
  'manali', 'kerala', 'ooty', 'pondicherry', 'gokarna', 'hampi', 'udaipur', 'agra', 'shimla', 'rishikesh', 'leh',
  'ladakh', 'kashmir', 'mysore', 'mysuru', 'chikmagalur', 'wayanad', 'munnar', 'kodaikanal', 'lonavala', 'alibaug',
  'amritsar', 'chandigarh', 'dubai', 'abu dhabi', 'thailand', 'bangkok', 'bali', 'singapore', 'vietnam',
  'sri lanka', 'maldives', 'nepal', 'london', 'paris', 'europe',
]

// Order matters: the first match wins.
const EXPENSE_WORDS: [string, RegExp][] = [
  ['exp-subs', /subscri/],
  ['exp-groceries', /grocer|supermarket|vegetable|fruit|\bmilk|quick commerce/],
  ['exp-care', /hair|salon|groom|laundry|personal care|beauty|\bspa\b/],
  ['exp-transport', /transport|\bcab|taxi|\bauto\b|fuel|petrol|diesel|metro|parking|\btoll|cycle|\bbike|\bcar\b|commut|scoot/],
  ['exp-travel', /travel|flight|hotel|holiday|vacation|\btrip/],
  ['exp-food', /food|restaurant|dining|\beat|lunch|dinner|breakfast|cafe|café|coffee|snack|\bchai|burger|pizza|\btaco|thali|softie|milkshake|biryani|\bkfc\b|mcdonald|domino|\bwater\b(?! bill| charge)/],
  ['exp-emi', /\bemi\b|\bloan|credit card/],
  ['exp-bills', /\bbills?\b|utilit|\brent\b|electric|water (bill|charge)|internet|wifi|recharge|\bgas\b|\bphone|mobile/],
  ['exp-health', /health|medic|doctor|pharma|hospital|dental/],
  ['exp-fitness', /\bgym|fitness|workout|sport|supplement/],
  ['exp-fun', /movie|leisure|entertain|\bgam(e|ing)|concert|hobb/],
  ['exp-nightlife', /drink|\bbars?\b|\bpub|alcohol|liquor|part(y|ies)|\bbeer/],
  ['exp-betting', /\bbet|poker|gambl/],
  ['exp-education', /educat|course|\bbooks?\b|exam|college|school|tuition/],
  ['exp-gifts', /gift|charity|donat/],
  ['exp-shopping', /shopping|cloth|department|electronic|gadget|\bshoes/],
  ['exp-home', /\bhome\b|clean|\bmaid|furniture|repair|house/],
  ['exp-fees', /\bfees?\b|charges|\bfine|\btax/],
]

const INCOME_WORDS: [string, RegExp][] = [
  ['inc-salary', /salary|paycheck|wage|stipend/],
  ['inc-freelance', /freelance|side|consult/],
  ['inc-business', /business/],
  ['inc-refunds', /refund|cashback/],
  ['inc-interest', /interest|dividend|invest/],
  ['inc-giftsin', /gift/],
  ['inc-winnings', /poker|\bbet|winning|gambl/],
  ['inc-reimburse', /reimburs/],
  ['inc-rental', /rent/],
]

export const norm = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const planKey = (row: Pick<Row, 'type' | 'category'>) => `${row.type}|${norm(row.category)}`
const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase())

/** A shop named anywhere in the text. */
export function shopIn(value: string): [string, string] | undefined {
  const words = norm(value).split(' ')
  const hit = words.find((w) => Object.hasOwn(SHOPS, w))
  return hit ? SHOPS[hit] : undefined
}

export function keywordCategory(value: string, kind: Kind): string | undefined {
  const v = norm(value)
  return (kind === 'expense' ? EXPENSE_WORDS : INCOME_WORDS).find(([, re]) => re.test(v))?.[0]
}

export function planCategories(rows: Row[], categories: Category[]): CategoryPlan[] {
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    if (r.type === 'transfer') continue
    groups.set(planKey(r), [...(groups.get(planKey(r)) ?? []), r])
  }
  const top = categories.filter((c) => !c.parentId)

  return [...groups].map(([key, list]): CategoryPlan => {
    const kind = list[0].type as Kind
    const source = list[0].category || 'No category'
    const name = norm(source)
    const other = kind === 'expense' ? 'exp-other' : 'inc-otherin'
    /** Falls back to Other if you've removed the suggested category. */
    const known = (id: string) => (top.some((c) => c.id === id) ? id : other)
    const base = { key, kind, source, count: list.length, total: list.reduce((s, r) => s + r.amount, 0), trip: '', merchant: '' }

    const same = top.find((c) => c.kind === kind && norm(c.name) === name)
    if (same) return { ...base, target: same.id, reason: 'match' }

    if (kind === 'expense') {
      const shop = shopIn(source)
      if (shop) return { ...base, target: known(shop[1]), merchant: shop[0], reason: 'shop' }
      if (PLACES.some((p) => ` ${name} `.includes(` ${p} `))) {
        return { ...base, target: known('exp-travel'), trip: titleCase(source.toLowerCase()), reason: 'place' }
      }
    }

    const word = name && keywordCategory(name, kind)
    if (word && known(word) === word) return { ...base, target: word, reason: 'keyword' }

    // Several entries bunched into a few days under an unfamiliar name looks like a trip.
    if (kind === 'expense' && name && list.length >= 3) {
      const days = list.map((r) => fromKey(r.date).getTime() / 86_400_000)
      if (Math.max(...days) - Math.min(...days) <= 10) {
        return { ...base, target: known('exp-travel'), trip: titleCase(source.toLowerCase()), reason: 'dates' }
      }
    }
    return { ...base, target: other, reason: 'unsure' }
  })
    // Guesses worth checking come first, then the biggest.
    .sort((a, b) => Number(b.reason === 'unsure') - Number(a.reason === 'unsure') || b.total - a.total)
}

function accountType(name: string): AccountType {
  const n = norm(name)
  if (/cash/.test(n)) return 'cash'
  if (/card|credit/.test(n)) return 'card'
  if (/paytm|upi|gpay|phonepe|wallet/.test(n)) return 'wallet'
  if (/saving/.test(n)) return 'savings'
  return 'bank'
}

export function planAccounts(rows: Row[], accounts: Account[], defaultCurrency: string): AccountPlan[] {
  const seen = new Map<string, { count: number; currency?: string }>()
  for (const r of rows) {
    for (const [i, name] of [r.account, r.toAccount].entries()) {
      if (!name) continue
      const entry = seen.get(name) ?? { count: 0 }
      entry.count++
      if (i === 0) entry.currency ??= r.currency
      seen.set(name, entry)
    }
  }
  return [...seen].map(([source, { count, currency }]) => {
    const match = accounts.find((a) => norm(a.name) === norm(source))
    const code = currency === '₹' ? 'INR' : currency
    return {
      source,
      count,
      target: match?.id ?? NEW,
      type: accountType(source),
      currency: match?.currency ?? (code && CURRENCIES.includes(code) ? code : defaultCurrency),
      balance: '',
      rate: '',
    }
  })
}
