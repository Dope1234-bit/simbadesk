import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/brand'
import { Icon } from '../../components/icons'
import { PaymentDialog, StatusBadge } from '../../components/member'
import { Button, Card, ErrorBox, Input, Loading, PageTitle, useAsync, useDebounced } from '../../components/ui'
import { useToast } from '../../components/toast'
import { checkIn, checkinsOn, listMembers } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { dateOnly, localToday, timeOnly } from '../../lib/format'
import type { CheckinResult, Member } from '../../lib/types'

/** Front desk: type a name, phone or number, tap the member. Green means in; red asks for a payment. */
export function CheckInPage() {
  const { profile } = useAuth()
  const toast = useToast()
  const manager = profile?.role === 'owner' || profile?.role === 'admin'
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 250)
  const found = useAsync(() => (dq.length >= 2 ? listMembers(dq, 'all', 0, 8) : Promise.resolve(null)), [dq])
  const today = found.data?.today ?? localToday()
  const visits = useAsync(() => checkinsOn(localToday()), [])
  const [result, setResult] = useState<{ r: CheckinResult; m: Member } | null>(null)
  const [paying, setPaying] = useState<Member | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const go = async (m: Member, force = false) => {
    setBusy(m.id)
    try {
      const r = await checkIn(m.id, force)
      setResult({ r, m })
      if (r.status === 'ok') { visits.reload(); setQ(''); window.setTimeout(() => input.current?.focus(), 50) }
    } catch (e) { toast.fail(describeError(e)) } finally { setBusy(null) }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Check-in" subtitle={visits.data ? `${visits.data.length} in today` : undefined}
        action={<Link to="/kiosk" className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border-[1.5px] border-[#DCE4EF] bg-white px-4 text-sm font-bold text-brand"><Icon name="tablet" className="h-4 w-4" />Kiosk mode</Link>} />

      {result && <ResultCard result={result.r} member={result.m} manager={manager}
        onPay={() => { setPaying(result.m); setResult(null) }} onForce={() => { const m = result.m; setResult(null); void go(m, true) }} onClose={() => setResult(null)} />}

      <div className="relative mb-3">
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2 text-[#8A97AB]" />
        <Input ref={input} autoFocus aria-label="Find member" placeholder="Name, phone or member number" className="!min-h-14 !pl-12 !text-lg" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {dq.length >= 2 && (found.loading && !found.data ? <Loading /> : found.error ? <ErrorBox error={found.error} onRetry={found.reload} /> : found.data && (
        found.data.rows.length === 0 ? <p className="rounded-xl bg-white p-4 text-sm">No member found. <Link to="/members/new" className="font-bold text-brand underline">Add a new member</Link></p> : (
          <ul className="mb-5 overflow-hidden rounded-[18px] border border-[#EAF0F7] bg-white">
            {found.data.rows.map((m) => (
              <li key={m.id} className="border-b border-[#EEF2F7] last:border-0">
                <button type="button" disabled={busy !== null} onClick={() => void go(m)} className="flex min-h-[72px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface disabled:opacity-60">
                  <Avatar name={m.full_name} gender={m.gender} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-base font-bold text-strong">{m.full_name} <span className="text-xs font-semibold text-[#8A97AA]">#{m.member_no}</span></span><span className="block truncate text-xs">{m.phone}</span></span>
                  <span className="flex shrink-0 flex-col items-end gap-1"><StatusBadge expires={m.expires_on} today={today} /><span className="text-xs font-bold text-brand">{busy === m.id ? 'Checking in…' : 'Tap to check in'}</span></span>
                </button>
              </li>
            ))}
          </ul>
        )
      ))}

      <Card>
        <h2 className="mb-2 font-bold text-strong">Checked in today</h2>
        {visits.loading && !visits.data ? <Loading /> : !visits.data?.length ? <p className="py-3 text-sm">Nobody yet.</p> : (
          <ul className="divide-y divide-[#EEF2F7]">
            {visits.data.map((c) => (
              <li key={c.id}><Link to={`/members/${c.member_id}`} className="flex min-h-11 items-center gap-3 py-1.5">
                <span className="w-12 text-xs font-bold text-strong">{timeOnly(c.checked_in_at)}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-strong">{c.members?.full_name}</span>
                {c.method === 'kiosk' && <span className="text-[11px]">kiosk</span>}
                {c.unpaid && <span className="rounded-full bg-bad-bg px-2 py-0.5 text-[11px] font-bold text-bad">Unpaid</span>}
              </Link></li>
            ))}
          </ul>
        )}
      </Card>
      {paying && <PaymentDialog member={paying} today={today} onClose={() => setPaying(null)} onDone={() => { const m = paying; window.setTimeout(() => void go(m), 0) }} />}
    </div>
  )
}

function ResultCard({ result, member, manager, onPay, onForce, onClose }: { result: CheckinResult; member: Member; manager: boolean; onPay: () => void; onForce: () => void; onClose: () => void }) {
  const first = member.full_name.split(' ')[0]
  if (result.status === 'ok') {
    return (
      <div role="status" className="mb-4 flex items-center gap-4 rounded-[20px] bg-ok p-5 text-white shadow-lg">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/20"><Icon name="check" className="h-8 w-8" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-extrabold">Welcome, {first}!</span>
          <span className="block text-sm text-white/90">{result.paid ? (result.days_left === 0 ? 'Membership ends today: remind them to renew.' : `${result.days_left} day${result.days_left === 1 ? '' : 's'} left · visit ${result.visits}`) : 'Let in without a valid membership (marked unpaid).'}</span>
        </span>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15"><Icon name="x" /></button>
      </div>
    )
  }
  if (result.status === 'already') {
    return (
      <div role="status" className="mb-4 flex items-center gap-4 rounded-[20px] bg-brand p-5 text-white">
        <span className="min-w-0 flex-1"><span className="block text-lg font-extrabold">{first} is already in</span><span className="block text-sm text-brand-muted">Checked in at {timeOnly(result.at)}. A second tap within 2 hours counts once.</span></span>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15"><Icon name="x" /></button>
      </div>
    )
  }
  return (
    <div role="alert" className="mb-4 rounded-[20px] border-2 border-bad bg-bad-bg p-5">
      <p className="text-lg font-extrabold text-bad">{result.status === 'expired' ? `${first}'s membership ended ${dateOnly(result.expires_on)}` : `${first} has no membership yet`}</p>
      <p className="mt-1 text-sm text-bad">Take a payment, then they are checked in.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {manager ? <Button onClick={onPay}>Take payment</Button> : <span className="text-sm text-bad">Ask the front desk to take payment.</span>}
        <Button variant="secondary" onClick={onForce}>Let in once</Button>
      </div>
      <button type="button" onClick={onClose} className="mt-3 text-sm font-semibold text-bad underline">Close</button>
    </div>
  )
}
