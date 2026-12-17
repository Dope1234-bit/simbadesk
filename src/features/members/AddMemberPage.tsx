import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Icon } from '../../components/icons'
import { draftReady, draftToInput, emptyDraft, PaymentFields, usePlans, type PayDraft } from '../../components/member'
import { Button, Card, ErrorBox, Field, Input, PageTitle, Select, Textarea } from '../../components/ui'
import { addMember } from '../../lib/api'
import { localToday, money, newKey } from '../../lib/format'
import { GOAL_LABEL, SOURCE_LABEL, type Goal, type Source } from '../../lib/types'
import { useToast } from '../../components/toast'

const phoneOk = (p: string) => /^\+?[0-9 ()-]{7,20}$/.test(p.trim()) && p.replace(/\D/g, '').length >= 9

/** Sign up a new member. The front desk usually takes the first payment at the same time. */
export function AddMemberPage() {
  const nav = useNavigate()
  const toast = useToast()
  const { profile } = useAuth()
  const manager = profile?.role === 'owner' || profile?.role === 'admin'
  const { plans } = usePlans()
  const today = localToday()
  const [f, setF] = useState({ full_name: '', phone: '', gender: '', birthday: '', goal: '', emergency_name: '', emergency_phone: '', source: 'walk_in', notes: '' })
  const [more, setMore] = useState(false)
  const [pay, setPay] = useState(manager)
  const [draft, setDraft] = useState<PayDraft>(emptyDraft)
  const [dupOk, setDupOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const key = useMemo(() => newKey(), [])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  const dup = err instanceof Error && /phone_exists/.test(err.message)
  const ok = f.full_name.trim().length >= 2 && phoneOk(f.phone) && (!pay || draftReady(draft))

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!ok) return
    setBusy(true); setErr(null)
    try {
      const r = await addMember({
        full_name: f.full_name.trim(), phone: f.phone.trim(), gender: f.gender || null, birthday: f.birthday || null, goal: f.goal || null,
        emergency_name: f.emergency_name, emergency_phone: f.emergency_phone, source: f.source, notes: f.notes, allow_duplicate: dupOk,
        ...(pay && manager ? { payment: draftToInput(draft, key) } : {}),
      })
      toast.ok(`${f.full_name.trim().split(' ')[0]} added`)
      nav(`/members/${r.id}`, { replace: true, state: { welcome: true, payment: r.payment } })
    } catch (x) { setErr(x) } finally { setBusy(false) }
  }

  const chip = (on: boolean) => `min-h-11 rounded-xl border-[1.5px] px-3 text-sm font-semibold ${on ? 'border-brand bg-brand-soft text-brand' : 'border-[#DCE4EF] bg-white text-strong'}`
  return (
    <div className="mx-auto max-w-xl">
      <PageTitle title="Add member" subtitle="Name and phone are enough. Everything else can be added later." />
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Card className="flex flex-col gap-3">
          <Field label="Full name">{(id) => <Input id={id} autoFocus autoComplete="off" maxLength={80} placeholder="e.g. Tendai Moyo" value={f.full_name} onChange={set('full_name')} />}</Field>
          <Field label="Phone (WhatsApp)" hint="Reminders and receipts go to this number." error={f.phone && !phoneOk(f.phone) ? 'Enter a valid phone number, e.g. 0771 234 567.' : undefined}>
            {(id) => <Input id={id} type="tel" inputMode="tel" autoComplete="off" placeholder="0771 234 567" maxLength={20} value={f.phone} onChange={set('phone')} />}
          </Field>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#34445C]">Gender (optional)</p>
            <div className="flex gap-2">
              {[['female', 'Female'], ['male', 'Male']].map(([v, l]) => <button key={v} type="button" className={chip(f.gender === v)} onClick={() => setF({ ...f, gender: f.gender === v ? '' : v })}>{l}</button>)}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#34445C]">Main goal (optional)</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(GOAL_LABEL) as Goal[]).map((g) => <button key={g} type="button" className={chip(f.goal === g)} onClick={() => setF({ ...f, goal: f.goal === g ? '' : g })}>{GOAL_LABEL[g]}</button>)}
            </div>
          </div>
          <Field label="How did they hear about the gym?">{(id) => (
            <Select id={id} value={f.source} onChange={set('source')}>{(Object.keys(SOURCE_LABEL) as Source[]).filter((s) => s !== 'join_link').map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</Select>
          )}</Field>
          <button type="button" onClick={() => setMore((v) => !v)} className="self-start text-sm font-bold text-brand">{more ? '− Fewer details' : '+ Birthday, emergency contact, notes'}</button>
          {more && (
            <>
              <Field label="Birthday (optional)" hint="SimbaDesk reminds you to send a birthday message.">{(id) => <Input id={id} type="date" max={today} value={f.birthday} onChange={set('birthday')} />}</Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Emergency contact">{(id) => <Input id={id} maxLength={80} placeholder="Name" value={f.emergency_name} onChange={set('emergency_name')} />}</Field>
                <Field label="Their phone">{(id) => <Input id={id} type="tel" maxLength={30} value={f.emergency_phone} onChange={set('emergency_phone')} />}</Field>
              </div>
              <Field label="Notes">{(id) => <Textarea id={id} maxLength={500} value={f.notes} onChange={set('notes')} />}</Field>
            </>
          )}
        </Card>

        {manager && (
          <Card className="flex flex-col gap-3">
            <label className="flex min-h-11 items-center justify-between gap-3">
              <span><span className="block font-bold text-strong">Take the first payment now</span><span className="block text-xs">Untick if they are paying later.</span></span>
              <input type="checkbox" className="h-6 w-6" checked={pay} onChange={(e) => setPay(e.target.checked)} />
            </label>
            {pay && plans && <PaymentFields draft={draft} onChange={setDraft} plans={plans} expires={null} today={today} />}
          </Card>
        )}

        {dup && (
          <label className="flex items-start gap-3 rounded-xl bg-warn-bg p-3 text-sm text-warn">
            <input type="checkbox" className="mt-0.5 h-5 w-5" checked={dupOk} onChange={(e) => setDupOk(e.target.checked)} />
            <span>Another member already has this phone number. Tick if they share a phone (family), then save again.</span>
          </label>
        )}
        {err !== null && !(dup && dupOk) && <ErrorBox error={err} />}
        <Button type="submit" loading={busy} disabled={!ok} className="min-h-14 text-base">
          <Icon name="check" className="h-5 w-5" />{pay && manager && draft.amount ? `Add member and take ${money(draft.amount)}` : 'Add member'}
        </Button>
      </form>
    </div>
  )
}
