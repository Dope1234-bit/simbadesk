import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Icon } from '../../components/icons'
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, PageTitle, useAsync } from '../../components/ui'
import { gymLimits, listBillingPayments, listSaasPlans, submitEcocashPayment, type SaasPlan } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { dateOnly } from '../../lib/format'
import { PRODUCT, useGym, waLink } from '../../lib/gym'

const MONTHS = [{ m: 1, label: '1 month' }, { m: 3, label: '3 months' }, { m: 12, label: '12 months', note: '2 months free' }]
const ERR: Record<string, string> = {
  invalid_phone: 'Enter the EcoCash number that paid, e.g. 0771234567.',
  forbidden: 'Only the owner or front desk can pay for the gym.',
  invalid_reference: 'Type the confirmation code exactly as it is in the EcoCash SMS (letters, numbers and dots).',
  reference_used: 'That confirmation code has already been sent. Each EcoCash payment can be used once.',
  invalid_plan: 'Choose a plan first.',
}
const errCode = (e: unknown) => { const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? ''); return Object.keys(ERR).find((k) => m.includes(k)) }
const STATUS: Record<string, { label: string; tone: 'ok' | 'bad' | 'warn' | 'neutral' | 'info' }> = {
  trial: { label: 'Free trial', tone: 'info' }, active: { label: 'Paid', tone: 'ok' }, past_due: { label: 'Payment due', tone: 'warn' },
  locked: { label: 'Read-only (unpaid)', tone: 'bad' }, suspended: { label: 'Suspended', tone: 'bad' },
}
const amount = (p: SaasPlan, months: number) => (Number(p.price_usd) * (months === 12 ? 10 : months)).toFixed(2)
const limit = (n: number | null | undefined) => (n == null ? 'Unlimited' : String(n))

/** Paying for SimbaDesk: send the money by EcoCash, type the SMS code, the SimbaDesk team confirms it and the plan switches on. */
export function BillingPage() {
  const gym = useGym()
  const { reloadGym } = useAuth()
  const d = useAsync(async () => { const [plans, lim, pays] = await Promise.all([listSaasPlans(), gymLimits(), listBillingPayments()]); return { plans, lim, pays } }, [])
  const [plan, setPlan] = useState('')
  const [months, setMonths] = useState(1)
  const [phone, setPhone] = useState('')
  const [ecoRef, setEcoRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [lastSent, setLastSent] = useState<{ reference: string; amount: string; plan: string; months: number; ref: string; phone: string } | null>(null)

  // while a payment is being checked, look again every 20 seconds; the moment it is approved the plan switches on here too
  const inReview = (d.data?.pays ?? []).some((p) => p.status === 'review')
  useEffect(() => {
    if (!inReview) return
    const t = window.setInterval(() => { d.reload(); void reloadGym() }, 20000)
    return () => window.clearInterval(t)
  }, [inReview]) // eslint-disable-line react-hooks/exhaustive-deps

  if (d.loading && !d.data) return <Loading />
  if (d.error) return <ErrorBox error={d.error} onRetry={d.reload} />
  const { plans, lim, pays } = d.data!
  const chosen = plans.find((p) => p.code === (plan || lim?.plan)) ?? plans[0]
  const st = STATUS[lim?.status ?? 'trial'] ?? STATUS.trial
  const latest = pays[0]
  const fresh = latest && Date.now() - new Date(latest.created_at).getTime() < 3 * 86400000

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Plan & billing" subtitle={`Pick a plan and pay with EcoCash. ${PRODUCT.name} is billed in US dollars.`} />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge><span className="font-bold text-strong">{plans.find((p) => p.code === lim?.plan)?.name ?? ''} plan</span></div>
        <p className="mt-2 text-sm">
          {lim?.status === 'trial' && `Free trial until ${dateOnly(lim.trial_ends_at)}. During the trial you get the Growth plan's limits.`}
          {lim?.status === 'active' && lim.paid_until && `Paid until ${dateOnly(lim.paid_until)}.`}
          {lim?.status === 'past_due' && 'Payment is due. Everything keeps working for 7 days, then the system becomes read-only until paid.'}
          {lim?.status === 'locked' && 'Read-only until paid. Nothing has been deleted: paying unlocks everything at once.'}
          {lim?.status === 'suspended' && `This gym is suspended. Contact ${PRODUCT.name} support.`}
        </p>
        <p className="mt-2 text-sm">Members: <strong>{lim?.members ?? 0}</strong> of {limit(lim?.max_members)} · Staff logins: <strong>{lim?.staff ?? 0}</strong> of {limit(lim?.max_staff)}</p>
      </Card>

      {latest && fresh && (
        <Card className="mb-5">
          <p className="text-sm font-bold text-strong">Your payment of ${Number(latest.amount).toFixed(2)} ({latest.reference})</p>
          <ol className="mt-3 flex items-center gap-2" aria-label="Payment progress">
            {[{ label: 'Payment sent', done: true, bad: false }, { label: latest.status === 'failed' ? 'Not confirmed' : 'Being checked', done: latest.status !== 'review', bad: latest.status === 'failed' }, { label: 'Plan on', done: latest.status === 'paid', bad: false }].map((s, i, all) => (
              <li key={s.label} className="flex flex-1 items-center gap-2">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.bad ? 'bg-bad text-white' : s.done ? 'bg-ok text-white' : 'bg-pop text-on-pop'}`}>{s.done && !s.bad ? <Icon name="check" className="h-4 w-4" /> : i + 1}</span>
                <span className={`text-xs font-semibold ${s.bad ? 'text-bad' : 'text-strong'}`}>{s.label}</span>
                {i < all.length - 1 && <span className={`h-0.5 flex-1 rounded ${s.done ? 'bg-ok' : 'bg-[#E3E9F2]'}`} />}
              </li>
            ))}
          </ol>
          {latest.status === 'review' && <p className="mt-3 text-xs">This page updates by itself. Usually done within a few hours. Your gym keeps working while we check.</p>}
          {latest.status === 'failed' && <p className="mt-3 text-sm text-bad">{latest.review_note ? `Reason: ${latest.review_note}. ` : ''}Check the code on your EcoCash SMS and send it again, or <a className="font-bold underline" href={waLink(PRODUCT.support.whatsapp, `Hi ${PRODUCT.name}, about my payment ${latest.reference}:`)} target="_blank" rel="noreferrer">WhatsApp us</a>.</p>}
          {latest.status === 'paid' && <p className="mt-3 text-sm font-semibold text-ok">Confirmed{latest.period_end ? `: paid until ${dateOnly(latest.period_end)}` : ''}. Thank you!</p>}
        </Card>
      )}

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-strong">Choose a plan</h2>
      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        {plans.map((p) => (
          <button key={p.code} type="button" onClick={() => setPlan(p.code)} aria-pressed={chosen?.code === p.code}
            className={`rounded-2xl border-2 bg-white p-3 text-left sm:p-4 ${chosen?.code === p.code ? 'border-brand bg-brand-soft shadow-lg' : 'border-[#DCE4EF]'}`}>
            <p className="text-sm font-extrabold text-strong sm:text-base">{p.name}</p>
            <p className="text-xl font-extrabold text-brand sm:text-2xl">${Number(p.price_usd).toFixed(0)}<span className="text-xs font-semibold text-ink">/mo</span></p>
            <p className="mt-1 text-[11px] leading-snug sm:text-sm">{limit(p.max_members)} members<br />{limit(p.max_staff)} staff logins</p>
          </button>
        ))}
      </div>

      {chosen && (
        <Card className="mb-6 flex flex-col gap-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="How many months">
            {MONTHS.map((x) => <Button key={x.m} type="button" variant={months === x.m ? 'primary' : 'secondary'} onClick={() => setMonths(x.m)}>{x.label}{x.note ? ` (${x.note})` : ''}</Button>)}
          </div>
          <div className="rounded-2xl bg-brand p-5 text-white">
            <p className="text-sm text-brand-muted">You pay</p>
            <p className="text-4xl font-extrabold tracking-tight">${amount(chosen, months)}</p>
            <p className="mt-1 text-sm text-brand-muted">{chosen.name} plan · {months === 12 ? '12 months (2 free)' : `${months} month${months > 1 ? 's' : ''}`}</p>
          </div>
          <ol className="flex flex-col gap-4">
            <li className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pop text-sm font-extrabold text-on-pop">1</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-strong">Send ${amount(chosen, months)} by EcoCash (USD)</p>
                <p className="text-sm">To <strong className="font-mono text-strong">{PRODUCT.ecocash.number}</strong> · {PRODUCT.ecocash.name}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <a href="tel:*151%23" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white">Open EcoCash (*151#)</a>
                  <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE4EF] px-4 text-sm font-bold text-strong" onClick={() => { void navigator.clipboard?.writeText(PRODUCT.ecocash.number).then(() => setCopied(true)) }}>{copied ? 'Number copied' : 'Copy number'}</button>
                </div>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pop text-sm font-extrabold text-on-pop">2</span>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <p className="font-bold text-strong">Type in what the EcoCash SMS says</p>
                <Field label="EcoCash number that paid">{(id) => <Input id={id} type="tel" inputMode="tel" placeholder="0771234567" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
                <Field label="Confirmation code from the SMS" hint="Looks like MP241210.1234.A12345">{(id) => <Input id={id} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="MP…" value={ecoRef} onChange={(e) => setEcoRef(e.target.value.toUpperCase().replace(/\s/g, ''))} />}</Field>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pop text-sm font-extrabold text-on-pop">3</span>
              <p className="min-w-0 flex-1 text-sm"><strong className="text-strong">We check it and switch your plan on</strong>, usually within a few hours. Your gym keeps working while we check.</p>
            </li>
          </ol>
          {err && <p role="alert" className="rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{err}</p>}
          {lastSent && (
            <div role="status" className="flex flex-col gap-3 rounded-2xl bg-ok-bg p-4">
              <p className="font-bold text-ok">Got it, thank you. We are checking your payment.</p>
              <p className="text-sm text-ok">For the fastest check, send us the proof on WhatsApp. The message is ready, just tap send.</p>
              <a className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 font-bold text-[#0B3D1F]"
                href={waLink(PRODUCT.support.whatsapp, `Hi ${PRODUCT.name}, I have paid for my gym.\nGym: ${gym?.name ?? ''} (code ${gym?.slug ?? ''})\nPlan: ${lastSent.plan}, ${lastSent.months} month${lastSent.months > 1 ? 's' : ''}\nAmount: $${lastSent.amount}\nEcoCash code: ${lastSent.ref}\nPaid from: ${lastSent.phone}\nReference: ${lastSent.reference}`)}
                target="_blank" rel="noreferrer"><Icon name="whatsapp" className="h-5 w-5" />Send proof on WhatsApp</a>
            </div>
          )}
          <Button loading={busy} disabled={phone.replace(/\D/g, '').length < 9 || ecoRef.trim().length < 6} className="min-h-[54px] text-base" onClick={async () => {
            setBusy(true); setErr(null); setLastSent(null)
            try {
              const r = await submitEcocashPayment(chosen.code, months, ecoRef, phone)
              setLastSent({ reference: r.reference, amount: amount(chosen, months), plan: chosen.name, months, ref: ecoRef.trim().toUpperCase(), phone }); setEcoRef(''); d.reload()
            } catch (e) { const c = errCode(e); setErr(c ? ERR[c] : describeError(e)) } finally { setBusy(false) }
          }}>I have paid ${amount(chosen, months)}</Button>
        </Card>
      )}

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-strong">Payments</h2>
      {pays.length === 0 ? <p className="text-sm">No payments yet.</p> : (
        <ul className="flex flex-col gap-2">
          {pays.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-sm">
              <span><strong>{p.reference}</strong> · {p.plan} · {p.months} mo · {dateOnly(p.created_at)}</span>
              <span className="flex items-center gap-2">${Number(p.amount).toFixed(2)}<Badge tone={p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : 'neutral'}>{p.status === 'review' ? 'being checked' : p.status === 'failed' ? 'not confirmed' : 'paid'}</Badge></span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs">Questions about billing? WhatsApp {PRODUCT.support.phone} or email {PRODUCT.support.email}.</p>
    </div>
  )
}
