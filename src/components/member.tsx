import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { listPlans, logFollowup, recordPayment } from '../lib/api'
import { dateOnly, dateShort, daysBetween, durationLabel, localToday, memberState, money, newKey, shiftDate } from '../lib/format'
import { fillTemplate, templateText, waLink, type TemplateKey } from '../lib/gym'
import { METHOD_LABEL, type DurationUnit, type PayMethod, type Payment, type PaymentInput, type Plan } from '../lib/types'
import { Badge, Button, ErrorBox, Field, Input, Modal, Notice, Select, Spinner } from './ui'
import { Icon } from './icons'
import { useToast } from './toast'

/** Paid / ending soon / ended / never paid, from the membership end date. */
export function StatusBadge({ expires, today }: { expires: string | null | undefined; today: string }) {
  const s = memberState(expires, today)
  if (s === 'none') return <Badge tone="neutral">No membership</Badge>
  if (s === 'expired') return <Badge tone="bad">Ended {dateShort(expires)}</Badge>
  const d = daysBetween(today, expires!)
  if (s === 'expiring') return <Badge tone="warn">{d === 0 ? 'Ends today' : d === 1 ? 'Ends tomorrow' : `Ends in ${d} days`}</Badge>
  return <Badge tone="ok"><span aria-hidden="true">✓</span> Paid to {dateShort(expires)}</Badge>
}

/** Opens WhatsApp with the message typed in (free: it uses this phone's WhatsApp) and records that it was sent. */
export function WaButton({ phone, text, kind, memberId = null, leadId = null, children, className = '', onSent, compact }: {
  phone: string; text: string; kind: string; memberId?: string | null; leadId?: string | null; children?: ReactNode; className?: string; onSent?: () => void; compact?: boolean
}) {
  return (
    <a href={waLink(phone, text)} target="_blank" rel="noopener noreferrer"
      onClick={() => { void logFollowup(kind, memberId, leadId).then(() => { window.dispatchEvent(new Event('sd:followup-sent')); onSent?.() }).catch(() => {}) }}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white shadow-[0_6px_16px_rgba(31,168,85,0.25)] transition-all hover:bg-[#178C46] active:scale-[0.98] ${compact ? 'min-h-10 px-3' : ''} ${className}`}>
      <Icon name="whatsapp" className="h-[18px] w-[18px]" />{children ?? 'WhatsApp'}
    </a>
  )
}

/** The message for a member, filled from the gym's own wording. */
export function memberMessage(key: TemplateKey, m: { full_name: string; expires_on?: string | null; last_plan?: string | null }, extra: Record<string, string | number | null | undefined> = {}) {
  return fillTemplate(templateText(key), { name: m.full_name, date: m.expires_on ? dateOnly(m.expires_on) : '', plan: m.last_plan ?? 'membership', ...extra })
}
export const receiptMessage = (p: Pick<Payment, 'amount' | 'plan_name' | 'ends_on' | 'receipt_no'>, name: string) =>
  fillTemplate(templateText('receipt'), { name, amount: money(p.amount), plan: p.plan_name, date: dateOnly(p.ends_on), receipt: p.receipt_no })

// ------------------------------------------------------------------ taking a payment
export interface PayDraft { planId: string; amount: string; method: PayMethod; reference: string; customName: string; customValue: string; customUnit: DurationUnit; startsOn: string; paidOn: string; note: string }
export const emptyDraft = (): PayDraft => ({ planId: '', amount: '', method: 'cash', reference: '', customName: '', customValue: '1', customUnit: 'month', startsOn: '', paidOn: '', note: '' })
export const METHODS: PayMethod[] = ['cash', 'ecocash', 'onemoney', 'innbucks', 'bank', 'card', 'other']

export function draftReady(d: PayDraft): boolean {
  const amt = Number(d.amount)
  if (d.amount === '' || !Number.isFinite(amt) || amt < 0) return false
  if (d.planId === 'custom') return Number(d.customValue) >= 1 && Number(d.customValue) <= 366
  return d.planId !== ''
}
export function draftToInput(d: PayDraft, key: string): PaymentInput {
  const base = { amount: d.amount, method: d.method, reference: d.reference.trim() || undefined, starts_on: d.startsOn || undefined, paid_on: d.paidOn || undefined, note: d.note.trim() || undefined, key }
  return d.planId === 'custom'
    ? { ...base, plan_id: null, plan_name: d.customName.trim() || 'Custom', duration_value: Number(d.customValue), duration_unit: d.customUnit }
    : { ...base, plan_id: d.planId }
}
/** When the new period would start if the desk does not pick a date: renewals continue from the current end date. */
export const autoStart = (expires: string | null | undefined, today: string) => (expires && expires >= today ? shiftDate(expires, 1) : today)

export function usePlans() {
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  useEffect(() => { listPlans().then((p) => setPlans(p.filter((x) => x.active))).catch(setError) }, [])
  return { plans, error }
}

export function PaymentFields({ draft, onChange, plans, expires, today }: { draft: PayDraft; onChange: (d: PayDraft) => void; plans: Plan[]; expires?: string | null; today: string }) {
  const set = (p: Partial<PayDraft>) => onChange({ ...draft, ...p })
  const [moreDates, setMoreDates] = useState(Boolean(draft.startsOn || draft.paidOn))
  const plan = plans.find((p) => p.id === draft.planId)
  const start = draft.startsOn || autoStart(expires, today)
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-[#34445C]">Membership plan</p>
        <div className="grid grid-cols-2 gap-2">
          {plans.map((p) => (
            <button key={p.id} type="button" onClick={() => set({ planId: p.id, amount: String(Number(p.price)) })}
              className={`rounded-xl border-[1.5px] p-3 text-left transition-colors ${draft.planId === p.id ? 'border-brand bg-brand-soft' : 'border-[#DCE4EF] bg-white hover:bg-surface'}`}>
              <span className="block text-sm font-bold text-strong">{p.name}</span>
              <span className="block text-xs">{durationLabel(p.duration_value, p.duration_unit)} · {money(p.price)}</span>
            </button>
          ))}
          <button type="button" onClick={() => set({ planId: 'custom', amount: draft.planId === 'custom' ? draft.amount : '' })}
            className={`rounded-xl border-[1.5px] border-dashed p-3 text-left ${draft.planId === 'custom' ? 'border-brand bg-brand-soft' : 'border-[#DCE4EF] bg-white hover:bg-surface'}`}>
            <span className="block text-sm font-bold text-strong">Other</span><span className="block text-xs">A one-off deal or promo</span>
          </button>
        </div>
        {plans.length === 0 && <p className="mt-2 text-xs">No plans yet. <Link to="/plans" className="font-bold text-brand underline">Add your membership plans</Link> to make this one tap.</p>}
      </div>
      {draft.planId === 'custom' && (
        <div className="grid grid-cols-[1fr_5rem_7rem] gap-2">
          <Field label="Name">{(id) => <Input id={id} placeholder="e.g. December promo" value={draft.customName} onChange={(e) => set({ customName: e.target.value })} />}</Field>
          <Field label="Length">{(id) => <Input id={id} inputMode="numeric" value={draft.customValue} onChange={(e) => set({ customValue: e.target.value.replace(/\D/g, '') })} />}</Field>
          <Field label="Unit">{(id) => <Select id={id} value={draft.customUnit} onChange={(e) => set({ customUnit: e.target.value as DurationUnit })}><option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option></Select>}</Field>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount paid" hint={plan && Number(draft.amount) !== Number(plan.price) ? `Plan price is ${money(plan.price)}` : undefined}>
          {(id) => <Input id={id} inputMode="decimal" placeholder="0.00" value={draft.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^0-9.]/g, '') })} />}
        </Field>
        <Field label="Paid with">{(id) => <Select id={id} value={draft.method} onChange={(e) => set({ method: e.target.value as PayMethod })}>{METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</Select>}</Field>
      </div>
      {draft.method !== 'cash' && (
        <Field label="Reference (optional)" hint="The EcoCash / transfer confirmation code, so it can be matched later.">
          {(id) => <Input id={id} autoCapitalize="characters" maxLength={60} value={draft.reference} onChange={(e) => set({ reference: e.target.value })} />}
        </Field>
      )}
      {(draft.planId && draft.planId !== '') && (
        <p className="rounded-xl bg-surface p-3 text-sm">
          Starts <b className="text-strong">{dateOnly(start)}</b>{!draft.startsOn && expires && expires >= today ? ' (after the current membership ends)' : ''}.{' '}
          <button type="button" className="font-semibold text-brand underline" onClick={() => setMoreDates((v) => !v)}>{moreDates ? 'Hide dates' : 'Change dates'}</button>
        </p>
      )}
      {moreDates && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Starts on">{(id) => <Input id={id} type="date" value={draft.startsOn || start} onChange={(e) => set({ startsOn: e.target.value })} />}</Field>
          <Field label="Paid on">{(id) => <Input id={id} type="date" max={today} value={draft.paidOn || today} onChange={(e) => set({ paidOn: e.target.value })} />}</Field>
        </div>
      )}
    </div>
  )
}

/** Renew / take a payment for one member. Shows a receipt and the WhatsApp receipt button when done. */
export function PaymentDialog({ member, today, onClose, onDone }: {
  member: { id: string; full_name: string; phone: string; expires_on: string | null }; today?: string; onClose: () => void; onDone?: (p: Payment) => void
}) {
  const t = today ?? localToday()
  const { plans, error: plansErr } = usePlans()
  const [draft, setDraft] = useState<PayDraft>(emptyDraft)
  const key = useMemo(() => newKey(), [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const [done, setDone] = useState<Payment | null>(null)
  const toast = useToast()
  return (
    <Modal title={done ? 'Payment recorded' : `Take payment · ${member.full_name}`} onClose={onClose}>
      {done ? (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">{money(done.amount)} for {done.plan_name}. {member.full_name.split(' ')[0]} is paid until <b>{dateOnly(done.ends_on)}</b>. Receipt {done.receipt_no}.</Notice>
          <WaButton phone={member.phone} kind="receipt" memberId={member.id} text={receiptMessage(done, member.full_name)}>Send receipt on WhatsApp</WaButton>
          <div className="grid grid-cols-2 gap-2">
            <Link to={`/receipts/${done.id}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-[#DCE4EF] bg-white px-4 text-sm font-bold text-brand"><Icon name="printer" className="h-4 w-4" />Receipt</Link>
            <Button variant="secondary" onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : plans === null && !plansErr ? <div className="flex justify-center p-6"><Spinner /></div> : (
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault(); if (!draftReady(draft)) return
          setBusy(true); setErr(null)
          try { const p = await recordPayment(member.id, draftToInput(draft, key)); setDone(p); toast.ok('Payment saved'); onDone?.(p) } catch (x) { setErr(x) } finally { setBusy(false) }
        }}>
          {plansErr ? <ErrorBox error={plansErr} /> : null}
          <PaymentFields draft={draft} onChange={setDraft} plans={plans ?? []} expires={member.expires_on} today={t} />
          {err !== null && <ErrorBox error={err} />}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={busy} disabled={!draftReady(draft)}>Save payment{draft.amount ? ` · ${money(draft.amount)}` : ''}</Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

/** A big number on the home screen. */
export function Stat({ label, value, hint, tone = 'plain', to }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'plain' | 'ok' | 'warn' | 'bad' | 'brand'; to?: string }) {
  const ring = { plain: 'border-[#EAF0F7] bg-white', ok: 'border-ok/20 bg-ok-bg', warn: 'border-warn/20 bg-warn-bg', bad: 'border-bad/20 bg-bad-bg', brand: 'border-brand bg-brand text-white' }[tone]
  const inner = (
    <>
      <span className={`block text-xs font-bold uppercase tracking-[0.08em] ${tone === 'brand' ? 'text-brand-muted' : 'text-[#6B7A90]'}`}>{label}</span>
      <span className={`mt-1 block text-[28px] font-extrabold leading-none tracking-tight ${tone === 'brand' ? 'text-white' : 'text-strong'}`}>{value}</span>
      {hint && <span className={`mt-1.5 block text-xs ${tone === 'brand' ? 'text-brand-muted' : ''}`}>{hint}</span>}
    </>
  )
  const cls = `block rounded-[18px] border p-4 shadow-[0_1px_2px_rgba(14,27,46,0.04)] ${ring}`
  return to ? <Link to={to} className={`${cls} transition-shadow hover:shadow-md`}>{inner}</Link> : <div className={cls}>{inner}</div>
}
