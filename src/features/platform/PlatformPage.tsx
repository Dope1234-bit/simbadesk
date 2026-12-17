import { useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, Modal, Select, useAsync } from '../../components/ui'
import { platformResetLogin, platformGymStaff, platformPendingPayments, platformReviewPayment, platformGyms, platformSummary, platformUpdateGym, type PlatformGym } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { dateOnly } from '../../lib/format'
import { PRODUCT, waLink } from '../../lib/gym'
import { Icon } from '../../components/icons'
import type { PendingPayment } from '../../lib/api'

const TONE: Record<string, 'ok' | 'bad' | 'warn' | 'info' | 'neutral'> = { active: 'ok', trial: 'info', past_due: 'warn', locked: 'bad', suspended: 'bad' }
type Action = 'suspend' | 'unsuspend' | 'extend_trial' | 'grant_days'
const ACTIONS: { v: Action; label: string; days?: boolean }[] = [
  { v: 'extend_trial', label: 'Extend trial', days: true }, { v: 'grant_days', label: 'Add paid days (paid another way)', days: true },
  { v: 'suspend', label: 'Suspend (read-only)' }, { v: 'unsuspend', label: 'Lift suspension' },
]

/** The SimbaDesk team's view: every gym as an account, in numbers only. No member or money record of a gym is shown. */
export function PlatformPage({ standalone = false }: { standalone?: boolean }) {
  const { signOut } = useAuth()
  const d = useAsync(async () => { const [sum, rows, pending] = await Promise.all([platformSummary(), platformGyms(), platformPendingPayments()]); return { sum, rows, pending } }, [])
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<PendingPayment | null>(null)
  const [reason, setReason] = useState('')
  const [done, setDone] = useState<{ p: PendingPayment; approved: boolean; note?: string } | null>(null)
  const review = async (p: PendingPayment, approve: boolean, note?: string) => {
    setReviewing(p.id)
    try { await platformReviewPayment(p.id, approve, note); setDone({ p, approved: approve, note }); setRejecting(null); setReason('') }
    catch (e) { window.alert(describeError(e)) } finally { setReviewing(null); d.reload() }
  }
  const tellGym = (x: { p: PendingPayment; approved: boolean; note?: string }) => waLink(x.p.phone, x.approved
    ? `Hi, this is ${PRODUCT.name}. Your payment of $${Number(x.p.amount).toFixed(2)} (EcoCash code ${x.p.ecocash_ref}) for ${x.p.gym_name} is confirmed. Your ${x.p.plan} plan is on. Thank you!`
    : `Hi, this is ${PRODUCT.name}. We could not confirm your payment for ${x.p.gym_name} (EcoCash code ${x.p.ecocash_ref}, $${Number(x.p.amount).toFixed(2)}). Reason: ${x.note}. Please check the SMS and send it again, or reply here.`)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [edit, setEdit] = useState<PlatformGym | null>(null)
  const [logins, setLogins] = useState<PlatformGym | null>(null)
  const rows = useMemo(() => (d.data?.rows ?? []).filter((s) => (filter === 'all' || s.status === filter) && `${s.name} ${s.slug} ${s.city ?? ''} ${s.owner_name ?? ''}`.toLowerCase().includes(q.toLowerCase())), [d.data, q, filter])

  if (d.loading && !d.data) return <Loading />
  if (d.error) return <div className="p-6"><ErrorBox error={d.error} onRetry={d.reload} /></div>
  const s = d.data!.sum
  const tile = (label: string, value: string | number, tone = 'text-strong') => <Card><p className="text-xs font-semibold uppercase">{label}</p><p className={`text-2xl font-extrabold ${tone}`}>{value}</p></Card>

  return (
    <div className={`mx-auto max-w-6xl ${standalone ? 'p-4 sm:p-6' : ''}`}>
      <div className="mb-5 flex items-center justify-between">
        <div><p className="text-sm font-bold text-brand">{PRODUCT.name} platform</p><h1 className="text-2xl font-extrabold text-strong">Gyms</h1></div>
        {standalone && <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>}
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tile('Monthly recurring', `$${Number(s.mrr_usd).toFixed(0)}`, 'text-ok')}
        {tile('Paid last 30 days', `$${Number(s.paid_30d_usd).toFixed(2)}`)}
        {tile('Gyms', `${s.gyms} (${s.signups_30d} new)`)}
        {tile('Trial / paid / due / locked', `${s.trial} / ${s.active} / ${s.past_due} / ${s.locked + s.suspended}`)}
      </div>
      {done && (
        <div role="status" className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 ${done.approved ? 'bg-ok-bg text-ok' : 'bg-bad-bg text-bad'}`}>
          <p className="font-bold">{done.approved ? `Approved: ${done.p.gym_name}'s plan is on.` : `Rejected: ${done.p.gym_name} will see the reason.`}</p>
          <span className="flex gap-2">
            <a href={tellGym(done)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-bold text-[#0B3D1F]"><Icon name="whatsapp" className="h-4 w-4" />Tell them on WhatsApp</a>
            <button type="button" onClick={() => setDone(null)} className="min-h-11 rounded-xl px-3 text-sm font-semibold">Close</button>
          </span>
        </div>
      )}
      <Card className="mb-6">
        <h2 className="mb-1 font-extrabold text-strong">EcoCash payments to check {d.data!.pending.length > 0 && <span className="ml-1 rounded-full bg-pop px-2 py-0.5 text-sm text-on-pop">{d.data!.pending.length}</span>}</h2>
        {d.data!.pending.length === 0
          ? <p className="text-sm">Nothing waiting. New payments show up here.</p>
          : <p className="mb-3 text-sm">Find each code in your EcoCash messages for {PRODUCT.ecocash.number}. Approving switches the gym's plan on at once.</p>}
        <ul className="flex flex-col gap-3">
          {d.data!.pending.map((p) => (
            <li key={p.id} className="rounded-2xl border border-[#E3E9F2] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-2xl font-extrabold text-strong">${Number(p.amount).toFixed(2)}</p>
                  <p className="text-sm font-semibold text-strong">{p.gym_name} <span className="font-normal text-ink">· {p.plan}, {p.months} mo</span></p>
                </div>
                <span className="text-xs">{dateOnly(p.created_at)}</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-surface p-3 text-sm">
                <div><dt className="text-xs">EcoCash code</dt><dd className="font-mono font-bold text-strong">{p.ecocash_ref}</dd></div>
                <div><dt className="text-xs">Paid from</dt><dd className="font-mono font-bold text-strong">{p.phone}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button loading={reviewing === p.id} onClick={() => void review(p, true)}><Icon name="check" className="h-4 w-4" />Approve</Button>
                <Button variant="secondary" disabled={reviewing === p.id} onClick={() => { setRejecting(p); setReason('') }}>Reject</Button>
                <a href={waLink(p.phone, `Hi, this is ${PRODUCT.name} about your payment for ${p.gym_name} (EcoCash code ${p.ecocash_ref}).`)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-strong hover:bg-surface"><Icon name="whatsapp" className="h-4 w-4" />WhatsApp payer</a>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {rejecting && (
        <Modal title="Why is it rejected?" onClose={() => setRejecting(null)}>
          <p className="mb-3 text-sm">The gym sees this reason.</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {['Not found on my EcoCash statement', 'Wrong amount', 'Code does not match', 'Sent to the wrong number'].map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${reason === r ? 'border-brand bg-brand-soft text-brand' : 'border-[#DCE4EF] text-strong'}`}>{r}</button>
            ))}
          </div>
          <Field label="Reason">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <Button variant="danger" className="mt-4 w-full" disabled={reason.trim().length < 3} loading={reviewing === rejecting.id} onClick={() => void review(rejecting, false, reason.trim())}>Reject payment</Button>
        </Modal>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label="Search gyms" placeholder="Search name, code, town, owner" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select aria-label="Status" value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-[12rem]">
          {['all', 'trial', 'active', 'past_due', 'locked', 'suspended'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}
        </Select>
      </div>
      <div className="overflow-x-auto rounded-2xl bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#EEF2F7] text-xs uppercase"><tr>{['Gym', 'Status', 'Plan', 'Trial / paid until', 'Staff', 'Members', 'Paid up', 'Check-ins 30d', 'Last active', 'Paid total', ''].map((h) => <th key={h} className="p-3">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-[#EEF2F7]">
                <td className="p-3"><p className="font-bold text-strong">{r.name}</p><p className="text-xs">{r.slug} · {r.city ?? '-'} · {r.owner_name ?? '-'} {r.phone ? `· ${r.phone}` : ''}</p>{!r.onboarded && <p className="text-xs text-warn">Setup not finished</p>}</td>
                <td className="p-3"><Badge tone={TONE[r.status] ?? 'neutral'}>{r.status.replace('_', ' ')}</Badge></td>
                <td className="p-3">{r.plan}</td>
                <td className="p-3">{r.status === 'trial' ? dateOnly(r.trial_ends_at) : r.paid_until ? dateOnly(r.paid_until) : '-'}</td>
                <td className="p-3 tabular-nums">{r.staff}</td><td className="p-3 tabular-nums">{r.members}</td><td className="p-3 tabular-nums">{r.paid_members}</td><td className="p-3 tabular-nums">{r.checkins_30d}</td>
                <td className="p-3">{r.last_activity ? dateOnly(r.last_activity) : '-'}</td>
                <td className="p-3 tabular-nums">${Number(r.paid_total).toFixed(2)}</td>
                <td className="p-3">
                  <span className="flex gap-2">
                    <Button variant="secondary" onClick={() => setEdit(r)}>Manage</Button>
                    <Button variant="secondary" onClick={() => setLogins(r)}>Logins</Button>
                    {r.phone && <a href={waLink(r.phone, `Hi ${r.owner_name ?? ''}, this is Libz from ${PRODUCT.name}. Welcome! I saw ${r.name} just joined. Need help setting up? I'm here.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.name}`} className="inline-flex min-h-11 items-center rounded-xl bg-[#25D366] px-3 text-[#0B3D1F]"><Icon name="chat" className="h-4 w-4" /></a>}
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="p-6 text-center">No gyms match.</td></tr>}
          </tbody>
        </table>
      </div>
      {logins && <GymLogins gym={logins} onClose={() => setLogins(null)} />}
      {edit && <ManageDialog gym={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); d.reload() }} />}
    </div>
  )
}

function ManageDialog({ gym, onClose, onDone }: { gym: PlatformGym; onClose: () => void; onDone: () => void }) {
  const [action, setAction] = useState<Action>('extend_trial')
  const [days, setDays] = useState('7')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const needsDays = ACTIONS.find((a) => a.v === action)?.days
  return (
    <Modal title={`Manage ${gym.name}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Field label="Action">{(id) => <Select id={id} value={action} onChange={(e) => setAction(e.target.value as Action)}>{ACTIONS.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}</Select>}</Field>
        {needsDays && <Field label="Days">{(id) => <Input id={id} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} />}</Field>}
        <Field label="Reason (kept in the gym's activity history)">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {err && <p role="alert" className="rounded-xl bg-bad-bg p-3 text-sm text-bad">{err}</p>}
        <Button loading={busy} variant={action === 'suspend' ? 'danger' : 'primary'} onClick={async () => {
          setBusy(true); setErr(null)
          try { await platformUpdateGym(gym.id, action, reason, needsDays ? Number(days) : undefined); onDone() } catch (e) { setErr(describeError(e)) } finally { setBusy(false) }
        }}>Confirm</Button>
      </div>
    </Modal>
  )
}

/** An owner or front-desk manager forgot their password: after confirming who they are on WhatsApp, give them a one-time starter password. */
function GymLogins({ gym, onClose }: { gym: PlatformGym; onClose: () => void }) {
  const staff = useAsync(() => platformGymStaff(gym.id), [gym.id])
  const [busy, setBusy] = useState<string | null>(null)
  const [made, setMade] = useState<{ username: string; password: string; full_name: string; code: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const msg = made ? `Hi ${made.full_name}, your ${PRODUCT.name} login is reset.\nGym code: ${made.code}\nUsername: ${made.username}\nStarter password: ${made.password}\nYou will choose a new password when you sign in: ${window.location.origin}/login` : ''
  return (
    <Modal title={`${gym.name}: logins`} onClose={onClose}>
      {made ? (
        <div className="flex flex-col gap-3">
          <p className="rounded-xl bg-ok-bg p-3 text-sm font-semibold text-ok">New starter password for {made.full_name}. It is shown only once. They must choose their own when they sign in.</p>
          <dl className="grid grid-cols-3 gap-2 rounded-xl bg-surface p-3 text-sm">
            <div><dt className="text-xs">Gym code</dt><dd className="font-mono font-bold text-strong">{made.code}</dd></div>
            <div><dt className="text-xs">Username</dt><dd className="font-mono font-bold text-strong">{made.username}</dd></div>
            <div><dt className="text-xs">Starter password</dt><dd className="select-all font-mono font-bold text-strong">{made.password}</dd></div>
          </dl>
          {gym.phone && <a href={waLink(gym.phone, msg)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-bold text-[#0B3D1F]"><Icon name="whatsapp" className="h-5 w-5" />Send it on WhatsApp ({gym.phone})</a>}
          <Button variant="secondary" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm">Only reset after you have confirmed on WhatsApp or by phone that it is really them.</p>
          {staff.loading && <Loading />}
          {(staff.data ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#E3E9F2] p-3">
              <span><span className="block font-bold text-strong">{p.full_name}</span><span className="text-xs">{p.role === 'owner' ? 'Owner' : 'Front desk'} · username <span className="font-mono">{p.username}</span>{!p.active && ' · removed'}</span></span>
              <Button variant="secondary" loading={busy === p.id} disabled={!p.active} onClick={async () => {
                if (!window.confirm(`Reset the password for ${p.full_name}? Their old password stops working.`)) return
                setBusy(p.id); setErr(null)
                try { setMade(await platformResetLogin(p.id)) } catch (e) { setErr(describeError(e)) } finally { setBusy(null) }
              }}>Reset password</Button>
            </div>
          ))}
          {err && <p role="alert" className="rounded-xl bg-bad-bg p-3 text-sm text-bad">{err}</p>}
        </div>
      )}
    </Modal>
  )
}
