import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Icon } from '../../components/icons'
import { draftReady, draftToInput, emptyDraft, PaymentFields, usePlans, WaButton, type PayDraft } from '../../components/member'
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageTitle, Select, Textarea, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { addLead, convertLead, listLeads, updateLead } from '../../lib/api'
import { ago, dateOnly, localToday, newKey } from '../../lib/format'
import { fillTemplate, joinUrl, templateText, useGym, waLink } from '../../lib/gym'
import { GOAL_LABEL, LEAD_STATUS_LABEL, SOURCE_LABEL, type Goal, type Lead, type LeadStatus, type Source } from '../../lib/types'

const OPEN: LeadStatus[] = ['new', 'contacted', 'trial_booked', 'trial_done']
const TONE: Record<LeadStatus, 'info' | 'warn' | 'ok' | 'neutral' | 'bad'> = { new: 'warn', contacted: 'info', trial_booked: 'info', trial_done: 'info', joined: 'ok', lost: 'neutral' }

/** Everyone interested in the gym: from the join page, walk-ins, Instagram, referrals. Reply, book a trial, sign them up. */
export function LeadsPage() {
  const gym = useGym()
  const toast = useToast()
  const leads = useAsync(listLeads, [])
  const [tab, setTab] = useState<'open' | 'joined' | 'lost'>('open')
  const [adding, setAdding] = useState(false)
  const [trial, setTrial] = useState<Lead | null>(null)
  const [joining, setJoining] = useState<Lead | null>(null)
  const today = localToday()
  const link = gym ? joinUrl(gym.slug) : ''
  const rows = (leads.data ?? []).filter((l) => (tab === 'open' ? OPEN.includes(l.status) : tab === 'joined' ? l.status === 'joined' : l.status === 'lost'))
  const setStatus = async (l: Lead, status: LeadStatus) => { try { await updateLead(l.id, { status }); leads.reload() } catch { toast.fail('Could not update. Try again.') } }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Leads & free trials" subtitle="People interested in joining. Reply fast, book a trial, sign them up." action={<Button onClick={() => setAdding(true)}><Icon name="plus" className="h-4 w-4" />Add lead</Button>} />
      {gym && (
        <Card className="mb-4 flex flex-col gap-3 border-pop/40">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pop text-on-pop"><Icon name="link" className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block font-bold text-strong">Your join page</span><span className="block text-sm">Post it on your WhatsApp status, Instagram bio and Facebook. Sign-ups land here.</span></span>
          </div>
          <p className="break-all rounded-xl bg-surface px-3 py-2 font-mono text-sm font-bold text-strong">{link}</p>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(link).then(() => toast.ok('Link copied'), () => toast.fail('Could not copy')) }}><Icon name="copy" className="h-4 w-4" />Copy</Button>
            <a href={`https://wa.me/?text=${encodeURIComponent(`Train with us at ${gym.name}! Book your free trial session here: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-[#1FA855] px-3 text-sm font-bold text-white"><Icon name="whatsapp" className="h-4 w-4" />Share</a>
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-[#DCE4EF] bg-white px-3 text-sm font-bold text-brand"><Icon name="eye" className="h-4 w-4" />View</a>
          </div>
        </Card>
      )}
      <div className="mb-3 flex gap-2" role="tablist">
        {([['open', 'Open'], ['joined', 'Joined'], ['lost', 'Not interested']] as const).map(([t, l]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${tab === t ? 'bg-brand text-white' : 'border border-[#DCE4EF] bg-white text-strong'}`}>
            {l}{leads.data ? ` (${(leads.data ?? []).filter((x) => (t === 'open' ? OPEN.includes(x.status) : t === 'joined' ? x.status === 'joined' : x.status === 'lost')).length})` : ''}
          </button>
        ))}
      </div>
      {leads.loading && !leads.data ? <Loading /> : leads.error ? <ErrorBox error={leads.error} onRetry={leads.reload} /> : rows.length === 0 ? (
        <Empty title={tab === 'open' ? 'No open leads' : 'Nobody here yet'} hint={tab === 'open' ? 'Share your join page, or add walk-in enquiries yourself.' : undefined} />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((l) => (
            <li key={l.id}><Card className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-strong">{l.full_name}</p>
                  <p className="text-sm"><a href={`tel:${l.phone.replace(/\s/g, '')}`} className="font-semibold text-brand">{l.phone}</a> · {SOURCE_LABEL[l.source]} · {ago(l.created_at)}</p>
                  {(l.goal || l.preferred_time) && <p className="text-xs">{[l.goal && GOAL_LABEL[l.goal], l.preferred_time && `prefers ${l.preferred_time}s`].filter(Boolean).join(' · ')}</p>}
                  {l.trial_on && <p className="mt-1 text-sm font-semibold text-strong">Trial: {dateOnly(l.trial_on)}{l.trial_on === today ? ' (today)' : ''}</p>}
                  {l.notes && <p className="mt-1 text-xs italic">{l.notes}</p>}
                </div>
                <Badge tone={TONE[l.status]}>{LEAD_STATUS_LABEL[l.status]}</Badge>
              </div>
              {l.status !== 'joined' && l.status !== 'lost' && (
                <div className="flex flex-wrap gap-2">
                  <WaButton compact phone={l.phone} kind="lead" leadId={l.id} text={fillTemplate(templateText('lead'), { name: l.full_name })} onSent={() => leads.reload()}>Reply</WaButton>
                  {l.status !== 'trial_booked' && l.status !== 'trial_done' && <Button variant="secondary" className="!min-h-10" onClick={() => setTrial(l)}><Icon name="calendar" className="h-4 w-4" />Book trial</Button>}
                  {l.status === 'trial_booked' && <Button variant="secondary" className="!min-h-10" onClick={() => void setStatus(l, 'trial_done')}><Icon name="check" className="h-4 w-4" />Trial done</Button>}
                  <Button className="!min-h-10" onClick={() => setJoining(l)}><Icon name="userPlus" className="h-4 w-4" />Joined</Button>
                  <Button variant="ghost" className="!min-h-10" onClick={() => void setStatus(l, 'lost')}>Not interested</Button>
                </div>
              )}
              {l.status === 'lost' && <div><Button variant="ghost" className="!min-h-10" onClick={() => void setStatus(l, 'contacted')}>Re-open</Button></div>}
            </Card></li>
          ))}
        </ul>
      )}
      {adding && <AddLeadDialog onClose={() => setAdding(false)} onSaved={() => { setAdding(false); leads.reload() }} />}
      {trial && <TrialDialog lead={trial} onClose={() => setTrial(null)} onSaved={() => { setTrial(null); leads.reload() }} />}
      {joining && <JoinDialog lead={joining} onClose={() => setJoining(null)} />}
    </div>
  )
}

function AddLeadDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ full_name: '', phone: '', goal: '', preferred_time: '', source: 'walk_in', trial_on: '', notes: '' })
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  const ok = f.full_name.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 9
  return (
    <Modal title="Add a lead" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!ok) return; setBusy(true); setErr(null)
        try { await addLead({ ...f, goal: (f.goal || null) as Goal | null, preferred_time: (f.preferred_time || null) as Lead['preferred_time'], trial_on: f.trial_on || null, source: f.source as Source }); onSaved() } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <Field label="Name">{(id) => <Input id={id} autoFocus maxLength={80} value={f.full_name} onChange={set('full_name')} />}</Field>
        <Field label="Phone (WhatsApp)">{(id) => <Input id={id} type="tel" maxLength={20} placeholder="0771 234 567" value={f.phone} onChange={set('phone')} />}</Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Goal">{(id) => <Select id={id} value={f.goal} onChange={set('goal')}><option value="">—</option>{(Object.keys(GOAL_LABEL) as Goal[]).map((g) => <option key={g} value={g}>{GOAL_LABEL[g]}</option>)}</Select>}</Field>
          <Field label="Where from">{(id) => <Select id={id} value={f.source} onChange={set('source')}>{(Object.keys(SOURCE_LABEL) as Source[]).filter((s) => s !== 'join_link').map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</Select>}</Field>
          <Field label="Best time">{(id) => <Select id={id} value={f.preferred_time} onChange={set('preferred_time')}><option value="">—</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></Select>}</Field>
          <Field label="Trial date (optional)">{(id) => <Input id={id} type="date" min={localToday()} value={f.trial_on} onChange={set('trial_on')} />}</Field>
        </div>
        <Field label="Notes">{(id) => <Textarea id={id} maxLength={500} value={f.notes} onChange={set('notes')} />}</Field>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} disabled={!ok}>Save lead</Button></div>
      </form>
    </Modal>
  )
}

function TrialDialog({ lead, onClose, onSaved }: { lead: Lead; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(localToday())
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)
  const msg = fillTemplate(templateText('trial'), { name: lead.full_name, date: dateOnly(date) })
  return (
    <Modal title={`Book a free trial · ${lead.full_name}`} onClose={saved ? onSaved : onClose}>
      {saved ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">Booked for <b>{dateOnly(date)}</b>. Let them know:</p>
          <a href={waLink(lead.phone, msg)} target="_blank" rel="noopener noreferrer" onClick={onSaved} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white"><Icon name="whatsapp" className="h-4 w-4" />Send on WhatsApp</a>
          <Button variant="secondary" onClick={onSaved}>Done</Button>
        </div>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr(null)
          try { await updateLead(lead.id, { trial_on: date, status: 'trial_booked' }); setSaved(true) } catch (x) { setErr(x) } finally { setBusy(false) }
        }}>
          <Field label="Trial date">{(id) => <Input id={id} type="date" min={localToday()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          {err !== null && <ErrorBox error={err} />}
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Book trial</Button></div>
        </form>
      )}
    </Modal>
  )
}

/** The lead signs up: they become a member (and pay, if they are paying now). */
function JoinDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const nav = useNavigate()
  const { profile } = useAuth()
  const manager = profile?.role === 'owner' || profile?.role === 'admin'
  const { plans } = usePlans()
  const [pay, setPay] = useState(manager)
  const [draft, setDraft] = useState<PayDraft>(emptyDraft)
  const key = useMemo(() => newKey(), [])
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const ok = !pay || draftReady(draft)
  return (
    <Modal title={`${lead.full_name} joins`} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!ok) return; setBusy(true); setErr(null)
        try { const r = await convertLead(lead.id, pay && manager ? { payment: draftToInput(draft, key) } : {}); nav(`/members/${r.id}`, { state: { welcome: true, payment: r.payment } }) } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <p className="text-sm">They become a member with their name, phone and goal. Add more details on their page.</p>
        {manager && <label className="flex min-h-11 items-center justify-between gap-3 font-semibold text-strong">Take the first payment now<input type="checkbox" className="h-6 w-6" checked={pay} onChange={(e) => setPay(e.target.checked)} /></label>}
        {pay && manager && plans && <PaymentFields draft={draft} onChange={setDraft} plans={plans} expires={null} today={localToday()} />}
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} disabled={!ok}>Make member</Button></div>
      </form>
    </Modal>
  )
}
