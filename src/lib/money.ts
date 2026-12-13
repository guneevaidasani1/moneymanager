export const CURRENCIES = ['INR', 'AED', 'USD', 'EUR', 'GBP', 'SGD', 'THB', 'SAR', 'QAR', 'AUD', 'CAD', 'CHF', 'JPY', 'LKR', 'NPR', 'MYR']

const cache = new Map<string, Intl.NumberFormat>()

let hidden = false
/** "Hide amounts": every formatMoney call then shows dots, unless told otherwise. */
export const setHideAmounts = (hide: boolean) => void (hidden = hide)
export const amountsHidden = () => hidden

export function formatMoney(minor: number, currency = 'INR', alwaysShow = false): string {
  const digits = minor % 100 === 0 ? 0 : 2
  const key = `${currency}:${digits}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    cache.set(key, f)
  }
  if (hidden && !alwaysShow) {
    const symbol = f.formatToParts(0).find((part) => part.type === 'currency')?.value ?? currency
    return `${symbol}•••`
  }
  return f.format(minor / 100)
}

/** Parses a typed amount such as "1,00,000.50". Returns null if it isn't one. */
export function parseAmount(text: string): number | null {
  const s = text.replace(/[,\s]/g, '')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null
  return Math.round(Number(s) * 100)
}
