import { currency as gymCurrency } from './gym'
import type { DurationUnit } from './types'

export function money(amount: string | number | null | undefined, currency?: string): string {
  if (amount === null || amount === undefined || amount === '') return '—'
  const n = Number(amount)
  if (!Number.isFinite(n)) return '—'
  const c = currency ?? gymCurrency()
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: c, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n)
  } catch {
    return `${c} ${n.toFixed(2)}`
  }
}

const toDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = toDate(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
export function dateShort(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = toDate(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
export function timeOnly(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
export const dateTime = (iso: string | null | undefined) => (iso ? `${dateOnly(iso)}, ${timeOnly(iso)}` : '—')
/** "today", "yesterday", "3 days ago", or a date */
export function ago(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const days = Math.floor((startOfDay(new Date()).getTime() - startOfDay(toDate(iso)).getTime()) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return dateOnly(iso)
}
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Today's date on this device as YYYY-MM-DD (local calendar day, not UTC). */
export const localToday = () => isoDate(new Date())
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function shiftDate(iso: string, days: number): string {
  const d = toDate(iso)
  d.setDate(d.getDate() + days)
  return isoDate(d)
}
export const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000)
export const startOfMonth = (iso: string) => `${iso.slice(0, 8)}01`
export function startOfWeek(iso: string): string { const d = toDate(iso); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return isoDate(d) }

export const newKey = () => (globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)))

const UNIT: Record<DurationUnit, [string, string]> = { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] }
export const durationLabel = (n: number, unit: DurationUnit) => `${n} ${UNIT[unit][n === 1 ? 0 : 1]}`

/** Membership state from its end date, worked out against the gym's today. */
export type MemberState = 'active' | 'expiring' | 'expired' | 'none'
export function memberState(expires: string | null | undefined, today: string): MemberState {
  if (!expires) return 'none'
  if (expires < today) return 'expired'
  return daysBetween(today, expires) <= 7 ? 'expiring' : 'active'
}
export function stateLine(expires: string | null | undefined, today: string): string {
  if (!expires) return 'No membership yet'
  const d = daysBetween(today, expires)
  if (d < 0) return `Ended ${d === -1 ? 'yesterday' : `${-d} days ago`} (${dateShort(expires)})`
  if (d === 0) return 'Ends today'
  if (d === 1) return 'Ends tomorrow'
  return `Paid until ${dateOnly(expires)} · ${d} days left`
}
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
