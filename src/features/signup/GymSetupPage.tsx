import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Button, Card, ErrorBox, Field, Input, Loading, PageTitle, useAsync } from '../../components/ui'
import { finishOnboarding, gymOnboarding, listPlans, updateGymProfile, upsertPlan } from '../../lib/api'
import { joinUrl, patchGym, useGym, waLink } from '../../lib/gym'
import { describeError } from '../../lib/errors'
import { durationLabel, money } from '../../lib/format'
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY } from '../../lib/theme'
import type { DurationUnit } from '../../lib/types'
import { useToast } from '../../components/toast'
import { ColourPicker } from './ColourPicker'

const STEPS = ['Your gym', 'Plans & prices', 'Staff', 'Join link'] as const
/** The usual ways Zimbabwe gyms sell memberships. Only the ones given a price are added. */
const STARTERS: { name: string; value: number; unit: DurationUnit; hint: string }[] = [
  { name: 'Day pass', value: 1, unit: 'day', hint: 'One session' },
  { name: 'Weekly', value: 1, unit: 'week', hint: '7 days' },
  { name: 'Monthly', value: 1, unit: 'month', hint: 'Most popular' },
  { name: '3 months', value: 3, unit: 'month', hint: 'Quarter' },
  { name: '12 months', value: 1, unit: 'year', hint: 'Full year' },
]

/** First-time setup for a new gym. Every step can be skipped and changed later. */
export function GymSetupPage() {
  const nav = useNavigate()
  const gym = useGym()
  const toast = useToast()
  const ob = useAsync(gymOnboarding, [])
  const plans = useAsync(listPlans, [])
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [d, setD] = useState({ name: gym?.name ?? '', tagline: gym?.tagline ?? '', brand_color: gym?.brand_color ?? DEFAULT_PRIMARY, brand_color_2: gym?.brand_color_2 ?? DEFAULT_SECONDARY, phone: gym?.phone ?? '', city: gym?.city ?? '', address: gym?.address ?? '', opening_hours: gym?.opening_hours ?? '' })
  const [prices, setPrices] = useState<Record<string, string>>({})

  if (ob.loading) return <Loading />
  if (ob.error) return <ErrorBox error={ob.error} onRetry={ob.reload} />

  const save = async (fn: () => Promise<unknown>, next: number) => {
    setBusy(true); setErr(null)
    try { await fn(); ob.reload(); setStep(next) } catch (e) { setErr(describeError(e)) } finally { setBusy(false) }
  }
  const saveDetails = () => save(async () => {
    const g = await updateGymProfile({ name: d.name, tagline: d.tagline, brand_color: d.brand_color, brand_color_2: d.brand_color_2, phone: d.phone, city: d.city, address: d.address, opening_hours: d.opening_hours })
    patchGym(g)
  }, 1)
  const existing = new Set((plans.data ?? []).map((p) => p.name.toLowerCase()))
  const savePlans = () => save(async () => {
    for (const s of STARTERS) {
      const v = prices[s.name]
      if (v && Number(v) >= 0 && !existing.has(s.name.toLowerCase())) await upsertPlan({ name: s.name, duration_value: s.value, duration_unit: s.unit, price: v })
    }
    plans.reload()
  }, 2)
  const link = gym ? joinUrl(gym.slug) : ''
  const done = () => save(async () => { await finishOnboarding(); patchGym({ onboarded_at: new Date().toISOString() }); nav('/') }, 3)

  return (
    <div className="mx-auto max-w-xl">
      <PageTitle title="Set up your gym" subtitle="Four quick steps. Skip anything and change it later in Settings." />
      <ol className="mb-5 grid grid-cols-4 gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}
              className={`w-full rounded-full px-1 py-1.5 text-[11px] font-bold sm:text-xs ${i === step ? 'bg-brand text-white' : i < step ? 'bg-ok-bg text-ok' : 'bg-[#EEF2F7] text-ink'}`}>{i + 1}. {s}</button>
          </li>
        ))}
      </ol>
      {err && <p role="alert" className="mb-3 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{err}</p>}

      {step === 0 && (
        <Card className="flex flex-col gap-4">
          <Field label="Gym name">{(id) => <Input id={id} value={d.name} maxLength={120} onChange={(e) => setD({ ...d, name: e.target.value })} />}</Field>
          <Field label="Slogan (optional)" hint="Shown on receipts and your join page.">{(id) => <Input id={id} value={d.tagline} maxLength={120} placeholder="e.g. Train hard. Live strong." onChange={(e) => setD({ ...d, tagline: e.target.value })} />}</Field>
          <ColourPicker primary={d.brand_color} secondary={d.brand_color_2} name={d.name} onChange={(p, c) => setD({ ...d, brand_color: p, brand_color_2: c })} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Town / city">{(id) => <Input id={id} value={d.city} maxLength={60} onChange={(e) => setD({ ...d, city: e.target.value })} />}</Field>
            <Field label="Gym WhatsApp">{(id) => <Input id={id} type="tel" value={d.phone} maxLength={30} onChange={(e) => setD({ ...d, phone: e.target.value })} />}</Field>
          </div>
          <Field label="Address (optional)" hint="So new members can find you.">{(id) => <Input id={id} value={d.address} maxLength={200} placeholder="e.g. 12 Main Street, next to OK Mart" onChange={(e) => setD({ ...d, address: e.target.value })} />}</Field>
          <Field label="Opening hours (optional)">{(id) => <Input id={id} value={d.opening_hours} maxLength={200} placeholder="e.g. Mon–Fri 5am–8pm, Sat 7am–1pm" onChange={(e) => setD({ ...d, opening_hours: e.target.value })} />}</Field>
          <Button loading={busy} onClick={() => void saveDetails()}>Save and continue</Button>
        </Card>
      )}

      {step === 1 && (
        <Card className="flex flex-col gap-4">
          <p className="text-sm">Type a price next to each plan you sell. Leave the others empty. You can add or change plans any time.</p>
          <ul className="flex flex-col gap-2">
            {STARTERS.map((s) => {
              const have = (plans.data ?? []).find((p) => p.name.toLowerCase() === s.name.toLowerCase())
              return (
                <li key={s.name} className="flex items-center gap-3 rounded-xl border border-[#E3E9F2] bg-white p-3">
                  <span className="min-w-0 flex-1"><span className="block font-bold text-strong">{s.name}</span><span className="block text-xs">{durationLabel(s.value, s.unit)} · {s.hint}</span></span>
                  {have ? <span className="rounded-full bg-ok-bg px-3 py-1 text-xs font-bold text-ok">{money(have.price)} ✓</span> : (
                    <Input aria-label={`${s.name} price`} inputMode="decimal" placeholder="Price" className="!w-28" value={prices[s.name] ?? ''} onChange={(e) => setPrices({ ...prices, [s.name]: e.target.value.replace(/[^0-9.]/g, '') })} />
                  )}
                </li>
              )
            })}
          </ul>
          <Link to="/plans" className="text-sm font-bold text-brand underline">Need something else (students, couples, classes)? Add custom plans</Link>
          <Button loading={busy} onClick={() => void savePlans()}>Save and continue</Button>
        </Card>
      )}

      {step === 2 && (
        <Card className="flex flex-col gap-4">
          <p className="text-sm">You have <strong>{ob.data?.staff ?? 1}</strong> login{ob.data?.staff === 1 ? '' : 's'}. Give each front-desk person and trainer their own login: they sign in with your gym code <strong>{gym?.slug}</strong>, and everything they record carries their name.</p>
          <Link to="/staff" className="inline-flex items-center gap-2 font-bold text-brand"><Icon name="userPlus" className="h-4 w-4" />Add front desk and trainers</Link>
          <Button onClick={() => setStep(3)}>Continue</Button>
        </Card>
      )}

      {step === 3 && gym && (
        <Card className="flex flex-col gap-4">
          <p className="text-sm">This is your gym’s own join page. Put it in your WhatsApp status, Instagram bio and Facebook page. Everyone who fills it in lands in <b>Leads</b>, ready for a WhatsApp reply.</p>
          <p className="break-all rounded-xl bg-surface p-3 font-mono text-sm font-bold text-strong">{link}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(link).then(() => toast.ok('Link copied'), () => toast.fail('Could not copy')) }}><Icon name="copy" className="h-4 w-4" />Copy link</Button>
            <a href={waLink(gym.phone ?? '', `Want to start training at ${gym.name}? Book your free trial here: ${link}`)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white"><Icon name="whatsapp" className="h-4 w-4" />Share</a>
          </div>
          <Button loading={busy} onClick={() => void done()}>Finish setup</Button>
        </Card>
      )}
    </div>
  )
}

/** On the home page until setup is finished. */
export function SetupReminder() {
  const ob = useAsync(gymOnboarding, [])
  if (!ob.data || ob.data.onboarded) return null
  const left = [!ob.data.has_details && 'gym details', ob.data.plans === 0 && 'membership plans', ob.data.staff <= 1 && 'staff logins'].filter(Boolean)
  return (
    <Link to="/setup" className="block rounded-2xl border-2 border-pop bg-pop-soft p-4">
      <p className="font-bold text-strong">Finish setting up your gym</p>
      <p className="text-sm">{left.length ? `Still to do: ${left.join(', ')}.` : 'All done. Tap to finish.'}</p>
    </Link>
  )
}
