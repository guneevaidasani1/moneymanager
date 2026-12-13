/** crypto.randomUUID needs HTTPS; getRandomValues also works over a LAN address. */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
}
