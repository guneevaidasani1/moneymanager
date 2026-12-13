/** A short stable fingerprint (FNV-1a). Not for secrets that matter. */
export function hash(s: string): string {
  let a = 0x811c9dc5
  let b = 0x1000193
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0
    b = Math.imul(b ^ s.charCodeAt(i), 0x85ebca6b) >>> 0
  }
  return a.toString(36) + b.toString(36)
}
