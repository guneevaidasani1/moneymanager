import { addDays, fromKey, toKey } from '../lib/date'
import type { Account, Budget, Recurring, Template, Trip, Txn, TxnType } from './types'

/** About four months of made-up, repeatable activity ending today. */
export function demoData(now: Date) {
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  /** A round-ish amount between lo and hi rupees, in paise. */
  const between = (lo: number, hi: number) => Math.round((lo + rand() * (hi - lo)) / 5) * 500
  const one = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  const today = toKey(now)

  const account = (id: string, name: string, type: Account['type'], start: number, order: number, currency = 'INR', rateToBase = 1): Account =>
    ({ id, name, type, currency, rateToBase, startingBalance: start * 100, order, archived: false, isDemo: true })
  const accounts = [
    account('demo-hdfc', 'HDFC Bank', 'bank', 60000, 2),
    account('demo-upi', 'Paytm UPI', 'wallet', 9000, 3),
    account('demo-card', 'Credit Card', 'card', 12000, 4),
    account('demo-aed', 'Dubai Cash', 'cash', 800, 5, 'AED', 23),
  ]

  const trips: Trip[] = [
    { id: 'demo-trip-coorg', name: 'Coorg Trip', emoji: '🌿', startDate: addDays(today, -24), endDate: addDays(today, -21), budget: 20000 * 100, active: false, isDemo: true },
    { id: 'demo-trip-mumbai', name: 'Mumbai', emoji: '🌆', startDate: addDays(today, -68), endDate: addDays(today, -66), active: false, isDemo: true },
  ]

  const transactions: Txn[] = []
  const add = (daysAgo: number, type: TxnType, amount: number, accountId: string, extra: Partial<Txn>) => {
    const n = transactions.length
    const hour = daysAgo === 0 ? 0 : 8 + Math.floor(rand() * 14)
    transactions.push({
      id: `demo-txn-${n}`,
      type,
      amount,
      accountId,
      date: addDays(today, -daysAgo),
      time: `${String(hour).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}`,
      createdAt: n,
      isDemo: true,
      ...extra,
    })
  }
  const spend = (daysAgo: number, amount: number, accountId: string, cat: string, merchant?: string, note?: string, tripId?: string) =>
    add(daysAgo, 'expense', amount, accountId, {
      categoryId: `exp-${cat}`,
      merchant,
      note,
      tripId,
    })

  for (let d = 0; d < 120; d++) {
    if (rand() < 0.45) spend(d, between(150, 900), 'demo-upi', 'groceries', one(['Instamart', 'Blinkit', 'Zepto']))
    if (rand() < 0.4) spend(d, between(200, 700), 'demo-upi', 'food', one(['Swiggy', 'Zomato']))
    if (rand() < 0.18) spend(d, between(600, 2200), 'demo-card', 'food', one(['Truffles', 'Toit', 'Meghana Foods']))
    if (rand() < 0.3) spend(d, between(90, 450), 'demo-upi', 'transport', one(['Uber', 'Rapido']))
    if (rand() < 0.2) spend(d, between(60, 320), 'acc-cash', 'food', 'Third Wave')
    if (rand() < 0.07) spend(d, between(400, 2500), 'demo-card', 'shopping', 'Amazon')
    if (rand() < 0.04) spend(d, between(250, 600), 'acc-cash', 'care')
    if (rand() < 0.04) spend(d, between(100, 800), 'demo-upi', 'health', 'Apollo Pharmacy')
    const dayOfMonth = fromKey(addDays(today, -d)).getDate()
    if (dayOfMonth === 1) {
      add(d, 'income', 85000 * 100, 'demo-hdfc', { categoryId: 'inc-salary', note: 'Monthly salary' })
      spend(d, 22000 * 100, 'demo-hdfc', 'bills', undefined, 'Flat rent')
      transactions.at(-1)!.recurringId = 'demo-rec-rent'
      for (const [to, rupees] of [['demo-upi', 17000], ['demo-card', 15000], ['acc-cash', 2500]] as const) {
        add(d, 'transfer', rupees * 100, 'demo-hdfc', { toAccountId: to, toAmount: rupees * 100 })
      }
    }
    if (dayOfMonth === 5) {
      spend(d, 649 * 100, 'demo-card', 'subs', 'Netflix')
      transactions.at(-1)!.recurringId = 'demo-rec-netflix'
    }
    if (dayOfMonth === 7) spend(d, 999 * 100, 'demo-hdfc', 'bills', 'Airtel')
    if (dayOfMonth === 12) spend(d, 119 * 100, 'demo-card', 'subs', 'Spotify')
  }

  const coorg = 'demo-trip-coorg'
  spend(24, 4800 * 100, 'demo-card', 'travel', 'RedBus', undefined, coorg)
  spend(23, 6400 * 100, 'demo-card', 'travel', 'Airbnb', undefined, coorg)
  spend(22, 1850 * 100, 'demo-upi', 'food', undefined, 'Dinner in Madikeri', coorg)
  spend(22, 1520 * 100, 'acc-cash', 'travel', undefined, 'Plantation tour', coorg)
  const mumbai = 'demo-trip-mumbai'
  spend(68, 5400 * 100, 'demo-card', 'travel', 'IndiGo', undefined, mumbai)
  spend(67, 2300 * 100, 'demo-card', 'nightlife', undefined, undefined, mumbai)
  spend(66, 1133 * 100, 'demo-upi', 'travel', 'Uber', 'Cab to airport', mumbai)
  spend(9, 45 * 100, 'demo-aed', 'food', undefined, 'Lunch at the airport')

  // A few quiet days, so the no-spend streak has something to show.
  const essential = ['exp-groceries', 'exp-transport', 'exp-bills', 'exp-health']
  const quietFrom = addDays(today, -2)
  const kept = transactions.filter((t) => t.date < quietFrom || t.type !== 'expense' || essential.includes(t.categoryId!) || t.tripId)
  transactions.splice(0, transactions.length, ...kept)

  // Money owed: a split dinner, a ticket someone else bought, and part paid back.
  const extra = (id: string, daysAgo: number, type: TxnType, rupees: number, fields: Partial<Txn>) =>
    transactions.push({ id, type, amount: rupees * 100, accountId: 'demo-upi', date: addDays(today, -daysAgo), time: '20:00', createdAt: transactions.length, isDemo: true, ...fields })
  extra('demo-owed-dinner', 6, 'expense', 2400, { categoryId: 'exp-food', merchant: 'Toit', note: 'Dinner with Sam', owed: { person: 'Sam', direction: 'for_them', amount: 1200 * 100 } })
  extra('demo-owed-ticket', 4, 'expense', 450, { categoryId: 'exp-fun', note: 'Movie ticket', owed: { person: 'Priya', direction: 'for_me', amount: 450 * 100 } })
  extra('demo-owed-back', 3, 'income', 500, { settles: 'Sam' })

  const templates: Template[] = [
    { id: 'demo-fav-cab', name: 'Cab to office', type: 'expense', amount: 250 * 100, accountId: 'demo-upi', categoryId: 'exp-transport', merchant: 'Uber', isDemo: true },
    { id: 'demo-fav-coffee', name: 'Coffee', type: 'expense', amount: 180 * 100, accountId: 'acc-cash', categoryId: 'exp-food', merchant: 'Third Wave', isDemo: true },
  ]

  const budgets: Budget[] = [
    { id: 'demo-budget-all', amount: 45000 * 100, isDemo: true },
    { id: 'demo-budget-food', categoryId: 'exp-food', amount: 8000 * 100, isDemo: true },
    { id: 'demo-budget-quick', categoryId: 'exp-groceries', amount: 6000 * 100, isDemo: true },
  ]

  const monthly = (id: string, name: string, rupees: number, accountId: string, cat: string, startDate: string, autoCreate: boolean): Recurring => ({
    id,
    name,
    template: { type: 'expense', amount: rupees * 100, accountId, categoryId: `exp-${cat}`, note: name, isDemo: true },
    frequency: 'monthly',
    startDate,
    nextDue: startDate,
    autoCreate,
    isDemo: true,
  })
  /** The next time this day of the month comes round, after today. */
  const upcoming = (day: number) => toKey(new Date(now.getFullYear(), now.getMonth() + (now.getDate() < day ? 0 : 1), day))
  const recurring: Recurring[] = [
    monthly('demo-rec-rent', 'Flat rent', 22000, 'demo-hdfc', 'bills', upcoming(1), true),
    monthly('demo-rec-netflix', 'Netflix', 649, 'demo-card', 'subs', upcoming(5), true),
    monthly('demo-rec-gym', 'Gym membership', 1500, 'demo-upi', 'fitness', today, false),
  ]

  return { accounts, trips, templates, transactions, budgets, recurring }
}
