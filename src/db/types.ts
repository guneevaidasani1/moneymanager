export type TxnType = 'expense' | 'income' | 'transfer'
export type Kind = 'expense' | 'income'
export type AccountType = 'cash' | 'bank' | 'card' | 'wallet' | 'savings'
export type Theme = 'dark' | 'light'

/** All money fields are integer minor units (paise, fils, cents). */
export interface Account {
  id: string
  name: string
  type: AccountType
  currency: string
  startingBalance: number
  /** 1 unit of `currency` = `rateToBase` units of the default currency. */
  rateToBase: number
  order: number
  archived: boolean
  isDemo?: boolean
}

export interface Category {
  id: string
  kind: Kind
  /** null for a top-level category. */
  parentId: string | null
  name: string
  icon: string
  color: string
  order: number
  hidden: boolean
  essential: boolean
}

export interface Txn {
  id: string
  type: TxnType
  /** Always positive, in the currency of `accountId`. */
  amount: number
  accountId: string
  toAccountId?: string
  /** Amount received, in the currency of `toAccountId`. */
  toAmount?: number
  categoryId?: string
  subcategoryId?: string
  merchant?: string
  tripId?: string
  note?: string
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  /** Local time, HH:mm. */
  time: string
  receiptId?: string
  /** `amount` is the part that's owed, in the account's currency. */
  owed?: { person: string; direction: 'for_them' | 'for_me'; amount: number }
  /** A payment that settles up with this person: neither spending nor income. */
  settles?: string
  recurringId?: string
  createdAt: number
  isDemo?: boolean
}

export interface Trip {
  id: string
  name: string
  emoji: string
  startDate?: string
  endDate?: string
  budget?: number
  active: boolean
  isDemo?: boolean
}

export interface Budget {
  id: string
  /** undefined = overall monthly budget. */
  categoryId?: string
  amount: number
  isDemo?: boolean
}

export interface Recurring {
  id: string
  name: string
  template: Omit<Txn, 'id' | 'date' | 'time' | 'createdAt'>
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
  /** The date the schedule counts from. */
  startDate: string
  nextDue: string
  autoCreate: boolean
  isDemo?: boolean
}

export interface Template {
  id: string
  name: string
  type: Kind
  amount: number
  accountId: string
  categoryId: string
  subcategoryId?: string
  merchant?: string
  note?: string
  isDemo?: boolean
}

export interface Receipt {
  id: string
  /** JPEG data URL, downscaled before saving. */
  data: string
}

export interface Settings {
  id: 'app'
  currency: string
  theme: Theme
  /** 0 = Sunday, 1 = Monday. */
  weekStart: 0 | 1
  /** 1–28. */
  monthStartDay: number
  lastAccountId?: string
  demoOffered: boolean
  hideAmounts?: boolean
  /** A screen lock, not encryption. */
  pin?: { salt: string; hash: string; length: number }
  /** YYYY-MM-DD of the last backup you saved. */
  lastBackupAt?: string
  /** Hour (0–23) after which to remind you to log; -1 is off. Unset means 8 pm. */
  reminderHour?: number
  /** The day you last waved the reminders away. */
  remindersDismissed?: string
}
