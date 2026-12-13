import type { Account, Category, Kind, Settings } from './types'

export const defaultSettings: Settings = {
  id: 'app',
  currency: 'INR',
  theme: 'dark',
  weekStart: 1,
  monthStartDay: 1,
  demoOffered: false,
}

export function defaultAccounts(): Account[] {
  const base = { currency: 'INR', startingBalance: 0, rateToBase: 1, archived: false }
  return [
    { ...base, id: 'acc-cash', name: 'Cash', type: 'cash', order: 0 },
    { ...base, id: 'acc-bank', name: 'Bank', type: 'bank', order: 1 },
  ]
}

type Seed = [slug: string, icon: string, name: string, color: string, essential?: boolean]

// The first eight are a validated colour-blind-safe set, in that order.
const EXPENSE: Seed[] = [
  ['food', 'food', 'Food & Restaurants', '#e76624'],
  ['groceries', 'basket', 'Quick Commerce', '#00a888', true],
  ['transport', 'car', 'Transport', '#d28e05', true],
  ['travel', 'plane', 'Travel', '#338ced'],
  ['shopping', 'bag', 'Shopping', '#e24d8b'],
  ['bills', 'receipt', 'Bills & Utilities', '#2f9e3f', true],
  ['subs', 'repeat', 'Subscriptions', '#9887ef'],
  ['health', 'health', 'Health', '#e04f50', true],
  ['fitness', 'fitness', 'Fitness', '#c9722f'],
  ['care', 'scissors', 'Personal Care', '#2aa3b8'],
  ['home', 'home', 'Home', '#a98463'],
  ['fun', 'movie', 'Entertainment', '#b565d9'],
  ['nightlife', 'drink', 'Nightlife & Drinks', '#c4587a'],
  ['education', 'education', 'Education', '#5a7be0'],
  ['gifts', 'gift', 'Gifts & Donations', '#d9667a'],
  ['betting', 'dice', 'Betting & Poker', '#3d9a7a'],
  ['emi', 'bank', 'EMI & Loans', '#7389a8', true],
  ['fees', 'fee', 'Fees & Charges', '#b26a6a'],
  ['other', 'other', 'Other', '#7c7c84'],
]

const INCOME: Seed[] = [
  ['salary', 'salary', 'Salary', '#2f9e3f'],
  ['freelance', 'laptop', 'Freelance / Side Income', '#338ced'],
  ['business', 'business', 'Business', '#9887ef'],
  ['refunds', 'refund', 'Refunds & Cashback', '#00a888'],
  ['interest', 'interest', 'Interest & Dividends', '#d28e05'],
  ['giftsin', 'gift', 'Gifts Received', '#e24d8b'],
  ['winnings', 'trophy', 'Poker / Betting Winnings', '#e76624'],
  ['reimburse', 'coins', 'Reimbursements', '#2aa3b8'],
  ['rental', 'key', 'Rental Income', '#a98463'],
  ['otherin', 'other', 'Other', '#7c7c84'],
]

/** Where entries go when their category is removed; these can't be removed. */
export const FALLBACK_CATEGORY: Record<Kind, string> = { expense: 'exp-other', income: 'inc-otherin' }

/** Stable ids, so backups and imports can rely on them. */
export function defaultCategories(): Category[] {
  const build = (kind: Kind, prefix: string, seeds: Seed[]) =>
    seeds.map(([slug, icon, name, color, essential], order): Category => ({
      id: `${prefix}-${slug}`, kind, parentId: null, name, icon, color, order, hidden: false, essential: !!essential,
    }))
  return [...build('expense', 'exp', EXPENSE), ...build('income', 'inc', INCOME)]
}
