import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/brand'
import { Icon } from '../../components/icons'
import { memberMessage, PaymentDialog, receiptMessage, StatusBadge, WaButton } from '../../components/member'
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, Modal, Notice, ReasonDialog, Select, Textarea, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { checkIn, getMember, memberAppLink, memberCheckins, memberFollowups, memberPayments, setMemberArchived, updateMember, voidPayment } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { ago, dateOnly, dateShort, daysBetween, localToday, money, stateLine, timeOnly } from '../../lib/format'
import { memberAppUrl, useGym, waLink, type TemplateKey } from '../../lib/gym'
import { GOAL_LABEL, METHOD_LABEL, SOURCE_LABEL, type CheckinResult, type Goal, type Member, type Payment, type Source } from '../../lib/types'

const KIND_LABEL: Record<string, string> = { expiring: 'Renewal reminder', expired: 'Membership ended', inactive: 'Not seen lately', welcome: 'Welcome', day7: 'One week in', review: 'Review request', lead: 'Lead reply', trial: 'Trial reminder', receipt: 'Receipt', birthday: 'Birthday', custom: 'Message' }

export function MemberPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const loc = useLocation() as { state?: { welcome?: boolean; payment?: Payment | null } }
  const { profile } = useAuth()
  const gym = useGym()
  const toast = useToast()
  const manager = profile?.role === 'owner' || profile?.role === 'admin'
  const today = localToday()
  const m = useAsync(() => getMember(id), [id])
  const pays = useAsync(() => (manager ? memberPayments(id) : Promise.resolve([] as Payment[])), [id, manager])
  const visits = useAsync(() => memberCheckins(id), [id])
  const sent = useAsync(() => memberFollowups(id), [id])
  const [dialog, setDialog] = useState<'pay' | 'wa' | 'edit' | 'archive' | 'app' | null>(null)
  const [voiding, setVoiding] = useState<Payment | null>(null)
  const [checkin, setCheckin] = useState<CheckinResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [welcome, setWelcome] = useState(Boolean(loc.state?.welcome))

  if (m.loading && !m.data) return <Loading />
  if (m.error) return <ErrorBox error={m.error} onRetry={m.reload} />
  const mem = m.data
  if (!mem) return <Notice tone="warn">Member not found. <Link to="/members" className="font-bold underline">Back to members</Link></Notice>
  const reloadAll = () => { m.reload(); pays.reload(); visits.reload(); sent.reload() }
  const first = mem.full_name.split(' ')[0]

  const doCheckIn = async (force = false) => {
    setBusy(true)
    try {
      const r = await checkIn(mem.id, force)
      setCheckin(r)
      if (r.status === 'ok') { toast.ok(`${first} checked in`); visits.reload(); m.reload() }
    } catch (e) { toast.fail(describeError(e)) } finally { setBusy(false) }
  }

  const lastPay = pays.data?.find((p) => p.status === 'recorded')
  const daysAway = mem.last_checkin_at ? daysBetween(mem.last_checkin_at.slice(0, 10), today) : null
  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={() => nav(-1)} className="flex items-center gap-1 self-start text-sm font-semibold text-brand"><Icon name="arrowLeft" className="h-4 w-4" />Back</button>

      <Card className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <Avatar name={mem.full_name} gender={mem.gender} className="h-14 w-14 text-lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold leading-tight text-strong">{mem.full_name}</h1>
            <p className="text-sm">#{mem.member_no} · <a href={`tel:${mem.phone.replace(/\s/g, '')}`} className="font-semibold text-brand">{mem.phone}</a></p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">{mem.status === 'archived' ? <Badge tone="neutral">Archived</Badge> : <StatusBadge expires={mem.expires_on} today={today} />}{mem.last_plan && <span className="text-xs">{mem.last_plan}</span>}</div>
          </div>
        </div>
        <p className="rounded-xl bg-surface p-3 text-sm font-semibold text-strong">{stateLine(mem.expires_on, today)}</p>
        {mem.status === 'active' ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Button onClick={() => void doCheckIn()} loading={busy} className="min-h-12"><Icon name="scan" className="h-5 w-5" />Check in</Button>
            {manager && <Button variant="secondary" className="min-h-12" onClick={() => setDialog('pay')}><Icon name="dollar" className="h-5 w-5" />{mem.expires_on ? 'Renew' : 'Take payment'}</Button>}
            <button type="button" onClick={() => setDialog('wa')} className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white sm:col-span-1"><Icon name="whatsapp" className="h-5 w-5" />WhatsApp {first}</button>
            <button type="button" onClick={() => setDialog('app')} className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-[#DCE4EF] bg-white px-4 text-sm font-bold text-brand sm:col-span-3"><Icon name="phone" className="h-4 w-4" />Send {first} the member app</button>
          </div>
        ) : manager && (
          <Button variant="secondary" loading={busy} onClick={async () => { setBusy(true); try { await setMemberArchived(mem.id, false); toast.ok('Member restored'); m.reload() } catch (e) { toast.fail(describeError(e)) } finally { setBusy(false) } }}>Restore member</Button>
        )}
      </Card>

      {welcome && (
        <Card className="flex flex-col gap-3 border-[#1FA855]/30">
          <p className="font-bold text-strong">Send {first} a welcome on WhatsApp?</p>
          <p className="text-sm">First impressions keep members. It opens WhatsApp with the message typed in.</p>
          <div className="flex flex-wrap gap-2">
            <WaButton phone={mem.phone} kind="welcome" memberId={mem.id} text={memberMessage('welcome', mem)} onSent={() => { setWelcome(false); sent.reload() }}>Send welcome</WaButton>
            {loc.state?.payment && <WaButton phone={mem.phone} kind="receipt" memberId={mem.id} text={receiptMessage(loc.state.payment, mem.full_name)} onSent={() => sent.reload()}>Send receipt</WaButton>}
            <Button variant="ghost" onClick={() => setWelcome(false)}>Not now</Button>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-2 flex items-center justify-between"><h2 className="font-bold text-strong">Details</h2><button type="button" onClick={() => setDialog('edit')} className="flex items-center gap-1 text-sm font-bold text-brand"><Icon name="edit" className="h-4 w-4" />Edit</button></div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
            <Info k="Joined" v={dateOnly(mem.joined_on)} />
            <Info k="Visits" v={`${mem.visits} · last ${ago(mem.last_checkin_at)}`} />
            <Info k="Goal" v={mem.goal ? GOAL_LABEL[mem.goal] : '—'} />
            <Info k="Birthday" v={mem.birthday ? dateShort(mem.birthday) : '—'} />
            <Info k="Came from" v={mem.source ? SOURCE_LABEL[mem.source] : '—'} />
            <Info k="Emergency" v={mem.emergency_name ? `${mem.emergency_name}${mem.emergency_phone ? ` · ${mem.emergency_phone}` : ''}` : '—'} />
          </dl>
          {mem.notes && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-surface p-3 text-sm">{mem.notes}</p>}
          {daysAway !== null && daysAway >= 7 && mem.expires_on && mem.expires_on >= today && <p className="mt-3 rounded-xl bg-warn-bg p-3 text-sm font-medium text-warn">Paying but not seen for {daysAway} days. A quick WhatsApp check-in helps keep them.</p>}
          {manager && mem.status === 'active' && <button type="button" onClick={() => setDialog('archive')} className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-bad"><Icon name="archive" className="h-4 w-4" />Archive member (left the gym)</button>}
        </Card>

        {manager && (
          <Card>
            <h2 className="mb-2 font-bold text-strong">Payments</h2>
            {pays.loading && !pays.data ? <Loading /> : pays.error ? <ErrorBox error={pays.error} onRetry={pays.reload} /> : !pays.data?.length ? <p className="py-3 text-sm">No payments yet.</p> : (
              <ul className="divide-y divide-[#EEF2F7]">
                {pays.data.map((p) => (
                  <li key={p.id} className={`flex items-center gap-3 py-2.5 ${p.status === 'voided' ? 'opacity-60' : ''}`}>
                    <Link to={`/receipts/${p.id}`} className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className={`font-bold text-strong ${p.status === 'voided' ? 'line-through' : ''}`}>{money(p.amount)}</span><span className="truncate text-sm">{p.plan_name}</span></span>
                      <span className="block text-xs">{dateShort(p.starts_on)} – {dateShort(p.ends_on)} · {METHOD_LABEL[p.method]} · {p.receipt_no}{p.status === 'voided' ? ` · cancelled: ${p.void_reason}` : ''}</span>
                    </Link>
                    {p.status === 'recorded' && <button type="button" onClick={() => setVoiding(p)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-bad hover:bg-bad-bg">Cancel</button>}
                  </li>
                ))}
              </ul>
            )}
            {lastPay && <div className="mt-3"><WaButton compact phone={mem.phone} kind="receipt" memberId={mem.id} text={receiptMessage(lastPay, mem.full_name)} onSent={() => sent.reload()}>Send last receipt</WaButton></div>}
          </Card>
        )}

        <Card>
          <h2 className="mb-2 font-bold text-strong">Recent visits</h2>
          {!visits.data?.length ? <p className="py-3 text-sm">No visits yet.</p> : (
            <ul className="flex flex-wrap gap-2">
              {visits.data.map((c) => <li key={c.id} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${c.unpaid ? 'bg-bad-bg text-bad' : 'bg-surface text-strong'}`} title={c.unpaid ? 'Let in without a valid membership' : undefined}>{dateShort(c.checked_in_at)} {timeOnly(c.checked_in_at)}</li>)}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-2 font-bold text-strong">WhatsApp messages sent</h2>
          {!sent.data?.length ? <p className="py-3 text-sm">None yet.</p> : (
            <ul className="divide-y divide-[#EEF2F7] text-sm">
              {sent.data.map((f) => <li key={f.id} className="flex justify-between py-2"><span className="font-semibold text-strong">{KIND_LABEL[f.kind] ?? f.kind}</span><span>{ago(f.sent_at)}</span></li>)}
            </ul>
          )}
        </Card>
      </div>

      {checkin && checkin.status !== 'ok' && (
        <Modal title={checkin.status === 'already' ? 'Already checked in' : 'No valid membership'} onClose={() => setCheckin(null)}>
          {checkin.status === 'already' ? <Notice tone="info">{first} was checked in at {timeOnly(checkin.at)}. A second tap within 2 hours counts once.</Notice> : (
            <div className="flex flex-col gap-3">
              <Notice tone="warn">{checkin.status === 'expired' ? `${first}'s membership ended on ${dateOnly(checkin.expires_on)}.` : `${first} has never paid.`} Take a payment first, or let them in once (it is marked unpaid).</Notice>
              <div className="grid grid-cols-2 gap-2">
                {manager && <Button onClick={() => { setCheckin(null); setDialog('pay') }}>Take payment</Button>}
                <Button variant="secondary" onClick={() => { setCheckin(null); void doCheckIn(true) }}>Let in once</Button>
              </div>
            </div>
          )}
        </Modal>
      )}
      {dialog === 'pay' && <PaymentDialog member={mem} today={today} onClose={() => setDialog(null)} onDone={() => { reloadAll() }} />}
      {dialog === 'app' && <AppLinkDialog mem={mem} onClose={() => setDialog(null)} />}
      {dialog === 'wa' && <WaDialog mem={mem} today={today} review={Boolean(gym?.review_link)} onClose={() => { setDialog(null); sent.reload() }} />}
      {dialog === 'edit' && <EditDialog mem={mem} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); m.reload() }} />}
      {dialog === 'archive' && <ReasonDialog title={`Archive ${mem.full_name}`} label="Why? (e.g. moved away, stopped training)" confirmLabel="Archive" minLength={3} danger
        onConfirm={async (r) => { await setMemberArchived(mem.id, true, r); toast.ok('Member archived'); m.reload() }} onClose={() => setDialog(null)} />}
      {voiding && <ReasonDialog title={`Cancel payment ${voiding.receipt_no}`} label="Why is this payment being cancelled?" confirmLabel="Cancel payment" danger
        onConfirm={async (r) => { await voidPayment(voiding.id, r); toast.ok('Payment cancelled'); reloadAll() }} onClose={() => setVoiding(null)} />}
    </div>
  )
}

const Info = ({ k, v }: { k: string; v: string }) => <div><dt className="text-xs uppercase tracking-wide text-[#8A97AA]">{k}</dt><dd className="font-semibold text-strong">{v}</dd></div>

function WaDialog({ mem, today, review, onClose }: { mem: Member; today: string; review: boolean; onClose: () => void }) {
  const away = mem.last_checkin_at ? daysBetween(mem.last_checkin_at.slice(0, 10), today) : daysBetween(mem.joined_on, today)
  const options: [TemplateKey, string][] = [
    ['expiring', 'Renewal reminder'], ['expired', 'Membership ended'], ['inactive', 'We miss you'], ['welcome', 'Welcome'], ['day7', 'One week in'], ['birthday', 'Happy birthday'],
    ...(review ? [['review', 'Ask for a Google review'] as [TemplateKey, string]] : []),
  ]
  const [custom, setCustom] = useState('')
  return (
    <Modal title={`WhatsApp ${mem.full_name.split(' ')[0]}`} onClose={onClose}>
      <p className="mb-3 text-sm">Pick a message. WhatsApp opens with it typed in; you can still change it before sending.</p>
      <ul className="flex flex-col gap-2">
        {options.map(([k, label]) => {
          const text = memberMessage(k, mem, { days: away })
          return (
            <li key={k} className="rounded-xl border border-[#E3E9F2] p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><span className="font-bold text-strong">{label}</span><WaButton compact phone={mem.phone} kind={k} memberId={mem.id} text={text} onSent={onClose}>Send</WaButton></div>
              <p className="line-clamp-2 text-xs">{text}</p>
            </li>
          )
        })}
        <li className="rounded-xl border border-dashed border-[#DCE4EF] p-3">
          <Field label="Your own message">{(id) => <Textarea id={id} value={custom} maxLength={1000} onChange={(e) => setCustom(e.target.value)} />}</Field>
          <div className="mt-2"><WaButton compact phone={mem.phone} kind="custom" memberId={mem.id} text={custom} onSent={onClose}>Send</WaButton></div>
        </li>
      </ul>
    </Modal>
  )
}

function EditDialog({ mem, onClose, onSaved }: { mem: Member; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ full_name: mem.full_name, phone: mem.phone, gender: mem.gender ?? '', birthday: mem.birthday ?? '', goal: mem.goal ?? '', emergency_name: mem.emergency_name ?? '', emergency_phone: mem.emergency_phone ?? '', source: mem.source ?? 'walk_in', notes: mem.notes ?? '', joined_on: mem.joined_on })
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  return (
    <Modal title="Edit member" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null)
        try { await updateMember(mem.id, { ...f, gender: f.gender || null, birthday: f.birthday || null, goal: f.goal || null }); onSaved() } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <Field label="Full name">{(id) => <Input id={id} maxLength={80} value={f.full_name} onChange={set('full_name')} />}</Field>
        <Field label="Phone (WhatsApp)">{(id) => <Input id={id} type="tel" maxLength={20} value={f.phone} onChange={set('phone')} />}</Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Gender">{(id) => <Select id={id} value={f.gender} onChange={set('gender')}><option value="">—</option><option value="female">Female</option><option value="male">Male</option></Select>}</Field>
          <Field label="Goal">{(id) => <Select id={id} value={f.goal} onChange={set('goal')}><option value="">—</option>{(Object.keys(GOAL_LABEL) as Goal[]).map((g) => <option key={g} value={g}>{GOAL_LABEL[g]}</option>)}</Select>}</Field>
          <Field label="Birthday">{(id) => <Input id={id} type="date" value={f.birthday} onChange={set('birthday')} />}</Field>
          <Field label="Joined on">{(id) => <Input id={id} type="date" value={f.joined_on} onChange={set('joined_on')} />}</Field>
          <Field label="Emergency contact">{(id) => <Input id={id} maxLength={80} value={f.emergency_name} onChange={set('emergency_name')} />}</Field>
          <Field label="Their phone">{(id) => <Input id={id} type="tel" maxLength={30} value={f.emergency_phone} onChange={set('emergency_phone')} />}</Field>
        </div>
        <Field label="Came from">{(id) => <Select id={id} value={f.source} onChange={set('source')}>{(Object.keys(SOURCE_LABEL) as Source[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</Select>}</Field>
        <Field label="Notes">{(id) => <Textarea id={id} maxLength={500} value={f.notes} onChange={set('notes')} />}</Field>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
      </form>
    </Modal>
  )
}

/** The member's own app: a personal link sent on WhatsApp. A new link replaces the old one (for a lost phone). */
function AppLinkDialog({ mem, onClose }: { mem: Member; onClose: () => void }) {
  const gym = useGym()
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const first = mem.full_name.split(' ')[0]
  const text = url ? `Hi ${first}, here is your ${gym?.name ?? 'gym'} member app: ${url}\nOpen it and add it to your home screen. To check in, scan the QR code at the door (works even with no data).` : ''
  return (
    <Modal title="Member app" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-sm">{first} gets their own app: membership card, days left, visits, and self check-in by scanning the QR code at your door. It works with no data and sends check-ins later.</p>
        {!url ? (
          <>
            <p className="text-xs">Making a new link switches off any link sent before.</p>
            {err !== null && <ErrorBox error={err} />}
            <Button loading={busy} onClick={async () => { setBusy(true); setErr(null); try { setUrl(memberAppUrl(await memberAppLink(mem.id))) } catch (e) { setErr(e) } finally { setBusy(false) } }}>Make {first}'s link</Button>
          </>
        ) : (
          <>
            <p className="break-all rounded-xl bg-surface p-3 font-mono text-xs text-strong">{url}</p>
            <a href={waLink(mem.phone, text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white"><Icon name="whatsapp" className="h-5 w-5" />Send on WhatsApp</a>
            <Button variant="secondary" onClick={onClose}>Done</Button>
          </>
        )}
      </div>
    </Modal>
  )
}
