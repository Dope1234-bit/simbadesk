import { useSyncExternalStore } from 'react'
import { applyTheme } from './theme'

/** The product. Change the name here and it changes everywhere. */
export const PRODUCT = {
  name: 'SimbaDesk', tagline: 'Gym management made for Zimbabwe.', domain: 'simbadesk.local',
  support: { email: 'libzenterprises@gmail.com', phone: '0771274824', whatsapp: '263771274824' },
  /** gyms pay straight to this EcoCash; the SimbaDesk team approves each payment */
  ecocash: { number: '0778627342', name: 'Libz Enterprises' },
} as const

export interface Gym {
  id: string
  name: string
  slug: string
  tagline: string | null
  brand_color: string
  brand_color_2: string | null
  city: string | null
  address: string | null
  phone: string | null
  email: string | null
  review_link: string | null
  opening_hours: string | null
  timezone: string
  currency: string
  templates: Record<string, string>
  plan: 'starter' | 'growth' | 'pro'
  status: 'trial' | 'active' | 'past_due' | 'locked' | 'suspended'
  trial_ends_at: string
  paid_until: string | null
  onboarded_at: string | null
  door_code: string
}
export const GYM_COLUMNS = 'id,name,slug,tagline,brand_color,brand_color_2,city,address,phone,email,review_link,opening_hours,timezone,currency,templates,plan,status,trial_ends_at,paid_until,onboarded_at,door_code'
/** The members' app: each member's own link, and the address the door QR code opens. */
export const memberAppUrl = (token: string) => `${window.location.origin}/me#t=${token}`
export const doorUrl = (code: string) => `${window.location.origin}/me?door=${code}`

const KEY = 'sd.gym'
const CODE_KEY = 'sd.gymCode'

let current: Gym | null = (() => { try { const r = localStorage.getItem(KEY); return r ? (JSON.parse(r) as Gym) : null } catch { return null } })()
const subs = new Set<() => void>()

/** The signed-in person's gym (null before sign-in). Set once the profile loads. */
export function setGym(g: Gym | null) {
  current = g
  try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY) } catch { /* blocked */ }
  applyTheme(g?.brand_color, g?.brand_color_2)
  subs.forEach((f) => f())
}
/** Merge a change (after settings are saved) without a reload. */
export const patchGym = (p: Partial<Gym>) => { if (current) setGym({ ...current, ...p }) }
export const getGym = () => current
export const useGym = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => current, () => current)
export const gymName = () => current?.name ?? PRODUCT.name
export const currency = () => current?.currency ?? 'USD'
applyTheme(current?.brand_color, current?.brand_color_2)

/** Sign-in: staff type the gym code once (remembered on this phone), then just their username. */
export const savedGymCode = () => { try { return localStorage.getItem(CODE_KEY) ?? '' } catch { return '' } }
export const saveGymCode = (c: string) => { try { localStorage.setItem(CODE_KEY, c) } catch { /* blocked */ } }
export const cleanCode = (c: string) => c.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
/** "tendai" + "iron-gym" -> tendai@iron-gym.simbadesk.local. A real email (the SimbaDesk team) is used as it is. */
export function loginEmail(username: string, code: string): string {
  const u = username.trim().toLowerCase()
  if (u.includes('@')) return u
  return `${u}@${cleanCode(code)}.${PRODUCT.domain}`
}

/** WhatsApp number: Zimbabwe numbers like 0771234567 become 263771234567. */
export function waNumber(phone: string): string {
  let n = phone.replace(/\D/g, '')
  if (n.startsWith('0')) n = '263' + n.slice(1)
  return n
}
/** A WhatsApp chat with the message typed in, ready to send. Costs nothing: it opens WhatsApp on this phone. */
export const waLink = (phone: string, text: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`

/** The public join page for a gym (people sign up for a free trial; it lands in Leads). */
export const joinUrl = (slug: string) => `${window.location.origin}/join/${slug}`

// ------------------------------------------------------------------ WhatsApp wording
export type TemplateKey = 'expiring' | 'expired' | 'inactive' | 'welcome' | 'day7' | 'review' | 'lead' | 'trial' | 'receipt' | 'birthday'
export const TEMPLATE_INFO: Record<TemplateKey, { label: string; when: string }> = {
  expiring: { label: 'Membership ending soon', when: 'Sent 3 days or less before the membership ends' },
  expired: { label: 'Membership ended', when: 'Sent after the membership has run out' },
  inactive: { label: 'Not seen for a week', when: 'A paying member who has not checked in for 7+ days' },
  welcome: { label: 'Welcome', when: 'A new member in their first days' },
  day7: { label: 'One week in', when: 'A week after joining' },
  review: { label: 'Ask for a review', when: 'Loyal members (8+ visits). Needs your Google review link in Settings' },
  lead: { label: 'Reply to a new lead', when: 'Someone asked about a free trial' },
  trial: { label: 'Trial reminder', when: 'The day before (or the day of) a free trial' },
  receipt: { label: 'Payment receipt', when: 'After a payment is recorded' },
  birthday: { label: 'Happy birthday', when: 'On a member\'s birthday' },
}
export const DEFAULT_TEMPLATES: Record<TemplateKey, string> = {
  expiring: 'Hi {name}, your {gym} membership ends on {date}. Renew before then to keep training without a break. You can pay by EcoCash or cash at the front desk.',
  expired: 'Hi {name}, your {gym} membership ended on {date}. We miss you! Renew this week and get straight back on track.',
  inactive: 'Hi {name}, we haven\'t seen you at {gym} for {days} days. Everything okay? Your membership runs until {date}, come through this week!',
  welcome: 'Welcome to {gym}, {name}! Your {plan} runs until {date}. Save this number and message us any time.',
  day7: 'Hi {name}, it\'s been a week since you joined {gym}. How is training going? Tell us if you need help with your program.',
  review: 'Hi {name}, thank you for training with us at {gym}! Would you leave us a quick Google review? It really helps a local gym: {link}',
  lead: 'Hi {name}, thanks for your interest in {gym}! When would you like to come in for your free trial session?',
  trial: 'Hi {name}, a reminder that your free trial at {gym} is on {date}. Bring water and a towel. See you!',
  receipt: 'Hi {name}, {gym} received {amount} for your {plan}. Your membership runs until {date}. Receipt {receipt}. Thank you!',
  birthday: 'Happy birthday {name}! Everyone at {gym} wishes you a great year. Come celebrate with a good session!',
}
export const templateText = (key: TemplateKey, g: Gym | null = current) => (g?.templates?.[key] || DEFAULT_TEMPLATES[key])
/** Fills {name} {gym} {date} {days} {plan} {amount} {link} {receipt}. The first name only, so it reads like a person wrote it. */
export function fillTemplate(text: string, v: Record<string, string | number | null | undefined>): string {
  return text.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const val = k === 'gym' ? (v.gym ?? current?.name) : k === 'link' ? (v.link ?? current?.review_link) : v[k]
    if (val === null || val === undefined) return ''
    if (k === 'name') return String(val).trim().split(/\s+/)[0]
    return String(val)
  }).replace(/ {2,}/g, ' ').replace(/ ([.,!?])/g, '$1').trim()
}
