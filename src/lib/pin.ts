/**
 * A screen lock to stop someone glancing through the app. It does not encrypt
 * anything, and a 4–6 digit PIN is small however it's scrambled.
 * Plain JS, because crypto.subtle is missing over http.
 */
import { hash } from './hash'
import { newId } from './id'

function scramble(pin: string, salt: string) {
  let value = `${salt}:${pin}`
  for (let i = 0; i < 500; i++) value = hash(`${salt}:${value}`)
  return value
}

export function makePin(pin: string) {
  const salt = newId()
  return { salt, hash: scramble(pin, salt), length: pin.length }
}

export const checkPin = (pin: string, saved: { salt: string; hash: string }) => scramble(pin, saved.salt) === saved.hash

export const validPin = (pin: string) => /^\d{4,6}$/.test(pin)
