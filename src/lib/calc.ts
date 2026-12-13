const isOp = (c: string) => c !== '' && '+−×÷'.includes(c)

/**
 * Evaluates a keypad expression such as "450+120×2" with normal precedence.
 * A trailing operator is ignored. Returns minor units, or null if unusable.
 */
export function evaluate(expr: string): number | null {
  const clean = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[+\-*/]+$/, '')
  if (!clean) return null
  const tokens = clean.match(/\d*\.?\d+\.?|[+\-*/]/g)
  if (!tokens || tokens.join('') !== clean || tokens.length % 2 === 0) return null

  const terms: number[] = []
  let op = '+'
  for (let i = 0; i < tokens.length; i++) {
    if (i % 2 === 1) {
      op = tokens[i]
      continue
    }
    const n = Number(tokens[i])
    if (!Number.isFinite(n)) return null
    if (op === '+') terms.push(n)
    else if (op === '-') terms.push(-n)
    else if (op === '*') terms.push(terms.pop()! * n)
    else if (n === 0) return null
    else terms.push(terms.pop()! / n)
  }
  return Math.round(terms.reduce((a, b) => a + b, 0) * 100)
}

/** Applies one keypad press to an expression. */
export function pressKey(expr: string, key: string): string {
  if (key === '⌫') return expr.slice(0, -1)
  const last = expr.slice(-1)
  if (isOp(key)) {
    if (!expr) return ''
    return isOp(last) ? expr.slice(0, -1) + key : expr + key
  }
  const current = expr.split(/[+−×÷]/).pop()!
  if (key === '.') return current.includes('.') ? expr : expr + (current ? '.' : '0.')
  const decimals = current.split('.')[1]
  if (decimals !== undefined && decimals.length >= 2) return expr
  if (current === '0') return expr.slice(0, -1) + key
  if (current.replace('.', '').length >= 10) return expr
  return expr + key
}
