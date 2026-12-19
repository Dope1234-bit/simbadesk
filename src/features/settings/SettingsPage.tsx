import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Icon } from '../../components/icons'
import { Button, Card, ErrorBox, Field, Input, PageTitle, Select, Textarea } from '../../components/ui'
import { useToast } from '../../components/toast'
import { gymNewDoorCode, updateGymProfile, updateTemplates } from '../../lib/api'
import QRCode from 'qrcode'
import { useEffect } from 'react'
import { DEFAULT_TEMPLATES, doorUrl, fillTemplate, joinUrl, patchGym, TEMPLATE_INFO, useGym, type TemplateKey } from '../../lib/gym'
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY } from '../../lib/theme'
import { ColourPicker } from '../signup/ColourPicker'

const CURRENCIES = [['USD', 'US dollar (USD)'], ['ZWG', 'Zimbabwe Gold (ZWG)'], ['ZAR', 'South African rand (ZAR)'], ['BWP', 'Botswana pula (BWP)'], ['ZMW', 'Zambian kwacha (ZMW)']]

/** Owner settings: the gym's details (shown on receipts and the join page), colours, and the wording of every WhatsApp message. */
export function SettingsPage() {
  const gym = useGym()
  const { profile } = useAuth()
  const toast = useToast()
  if (!gym) return null
  const owner = profile?.role === 'owner'
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageTitle title="Gym settings" subtitle="Shown on receipts, your join page and WhatsApp messages." />
      <DetailsCard key={gym.id} />
      <Card>
        <h2 className="mb-1 font-bold text-strong">Your join page</h2>
        <p className="mb-3 text-sm">People book a free trial here. Share it on WhatsApp status, Instagram and Facebook.</p>
        <div className="flex gap-2">
          <Input readOnly value={joinUrl(gym.slug)} onFocus={(e) => e.target.select()} />
          <Button variant="secondary" aria-label="Copy link" onClick={() => { void navigator.clipboard?.writeText(joinUrl(gym.slug)).then(() => toast.ok('Link copied'), () => toast.fail('Could not copy')) }}><Icon name="copy" className="h-4 w-4" /></Button>
        </div>
        <p className="mt-3 text-sm">Gym code for staff sign-in: <b className="font-mono text-strong">{gym.slug}</b>. Self check-in tablet: open <Link to="/kiosk" className="font-semibold text-brand underline">Kiosk mode</Link> on a tablet at the door.</p>
      </Card>
      <DoorCard />
      <TemplatesCard />
      {owner && <Card><h2 className="mb-1 font-bold text-strong">Your SimbaDesk plan</h2><p className="mb-3 text-sm">Plan, payments and limits.</p><Link to="/billing" className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border-[1.5px] border-[#DCE4EF] bg-white px-4 text-sm font-bold text-brand"><Icon name="wallet" className="h-4 w-4" />Plan & billing</Link></Card>}
    </div>
  )
}

function DetailsCard() {
  const gym = useGym()!
  const toast = useToast()
  const [f, setF] = useState({
    name: gym.name, tagline: gym.tagline ?? '', city: gym.city ?? '', address: gym.address ?? '', phone: gym.phone ?? '', email: gym.email ?? '',
    opening_hours: gym.opening_hours ?? '', currency: gym.currency, review_link: gym.review_link ?? '',
    brand_color: gym.brand_color || DEFAULT_PRIMARY, brand_color_2: gym.brand_color_2 || DEFAULT_SECONDARY,
  })
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  const linkOk = !f.review_link.trim() || /^https:\/\/\S+$/.test(f.review_link.trim())
  const ok = f.name.trim().length >= 2 && linkOk
  return (
    <Card>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!ok) return; setBusy(true); setErr(null)
        try {
          const saved = await updateGymProfile({ ...f, name: f.name.trim(), review_link: f.review_link.trim() })
          patchGym(saved); toast.ok('Saved')
        } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <h2 className="font-bold text-strong">Gym details</h2>
        <Field label="Gym name">{(id) => <Input id={id} maxLength={120} value={f.name} onChange={set('name')} />}</Field>
        <Field label="Tagline (optional)" hint="One line under your name on the join page">{(id) => <Input id={id} maxLength={120} placeholder="Train hard. Stay strong." value={f.tagline} onChange={set('tagline')} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="WhatsApp number">{(id) => <Input id={id} type="tel" maxLength={30} placeholder="0771 234 567" value={f.phone} onChange={set('phone')} />}</Field>
          <Field label="Email (optional)">{(id) => <Input id={id} type="email" maxLength={120} value={f.email} onChange={set('email')} />}</Field>
          <Field label="City / town">{(id) => <Input id={id} maxLength={60} value={f.city} onChange={set('city')} />}</Field>
          <Field label="Currency">{(id) => <Select id={id} value={f.currency} onChange={set('currency')}>{CURRENCIES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</Select>}</Field>
        </div>
        <Field label="Address">{(id) => <Input id={id} maxLength={200} placeholder="12 Main Street" value={f.address} onChange={set('address')} />}</Field>
        <Field label="Opening hours">{(id) => <Input id={id} maxLength={200} placeholder="Mon–Fri 5am–9pm · Sat 7am–2pm" value={f.opening_hours} onChange={set('opening_hours')} />}</Field>
        <Field label="Google review link (optional)" hint="Open your Google Business profile, tap “Ask for reviews” and paste the link" error={linkOk ? undefined : 'Paste the full link starting with https://'}>{(id) => <Input id={id} maxLength={300} placeholder="https://g.page/r/..." value={f.review_link} onChange={set('review_link')} />}</Field>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-[#34445C]">Colours</p>
          <ColourPicker primary={f.brand_color} secondary={f.brand_color_2} name={f.name} onChange={(p, s) => setF((v) => ({ ...v, brand_color: p, brand_color_2: s }))} />
        </div>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end"><Button type="submit" loading={busy} disabled={!ok}>Save details</Button></div>
      </form>
    </Card>
  )
}

function TemplatesCard() {
  const gym = useGym()!
  const toast = useToast()
  const keys = Object.keys(TEMPLATE_INFO) as TemplateKey[]
  const [open, setOpen] = useState<TemplateKey | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const current = (k: TemplateKey) => gym.templates?.[k] || DEFAULT_TEMPLATES[k]
  const save = async (k: TemplateKey, value: string) => {
    setBusy(true); setErr(null)
    try {
      const t = await updateTemplates({ [k]: value.trim() === DEFAULT_TEMPLATES[k] ? '' : value.trim() })
      patchGym({ templates: t }); setOpen(null); toast.ok('Message saved')
    } catch (x) { setErr(x) } finally { setBusy(false) }
  }
  const sample = (s: string) => fillTemplate(s, { name: 'Tendai Moyo', date: '16 Jan 2027', days: 9, plan: 'Monthly', amount: '$30', receipt: 'R-000123', link: gym.review_link ?? 'https://g.page/r/…' })
  return (
    <Card>
      <h2 className="font-bold text-strong">WhatsApp messages</h2>
      <p className="mb-3 text-sm">The words used for each reminder. Use <code className="rounded bg-surface px-1">{'{name}'}</code>, <code className="rounded bg-surface px-1">{'{gym}'}</code>, <code className="rounded bg-surface px-1">{'{date}'}</code>, <code className="rounded bg-surface px-1">{'{plan}'}</code> and they are filled in for each person.</p>
      <ul className="divide-y divide-[#EEF2F7]">
        {keys.map((k) => (
          <li key={k} className="py-3">
            {open === k ? (
              <div className="flex flex-col gap-2">
                <p className="font-semibold text-strong">{TEMPLATE_INFO[k].label}</p>
                <Textarea aria-label={TEMPLATE_INFO[k].label} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} />
                <p className="rounded-xl bg-[#E7F8EE] p-3 text-sm text-strong"><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#178C46]">Preview</span>{sample(text)}</p>
                {err !== null && <ErrorBox error={err} />}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" onClick={() => setText(DEFAULT_TEMPLATES[k])}>Use the default</Button>
                  <Button variant="secondary" onClick={() => setOpen(null)}>Cancel</Button>
                  <Button loading={busy} disabled={text.trim().length < 5} onClick={() => void save(k, text)}>Save</Button>
                </div>
              </div>
            ) : (
              <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => { setOpen(k); setText(current(k)); setErr(null) }}>
                <span className="min-w-0 flex-1"><span className="block font-semibold text-strong">{TEMPLATE_INFO[k].label}{gym.templates?.[k] ? <span className="ml-2 rounded-full bg-pop-soft px-2 py-0.5 text-[11px] font-bold text-pop-ink">edited</span> : null}</span><span className="block text-xs">{TEMPLATE_INFO[k].when}</span><span className="mt-1 line-clamp-2 block text-sm text-strong/80">{sample(current(k))}</span></span>
                <Icon name="edit" className="mt-1 h-4 w-4 shrink-0 text-brand" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The poster at the door: members scan it with their phone to check in (also with no network). */
function DoorCard() {
  const gym = useGym()!
  const toast = useToast()
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)
  const url = doorUrl(gym.door_code)
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: '#111827', light: '#FFFFFF' } }).then(setQr, () => setQr('')) }, [url])
  return (
    <Card>
      <h2 className="mb-1 font-bold text-strong">Door check-in poster</h2>
      <p className="mb-3 text-sm">Print this and stick it at the entrance. Members with the member app scan it to check in. Send a member their app from their page (“Send … the member app”).</p>
      <div className="print-area mx-auto flex max-w-xs flex-col items-center rounded-2xl border-2 border-brand p-5 text-center">
        <p className="text-lg font-black text-strong">{gym.name}</p>
        <p className="text-sm font-bold text-brand">Scan to check in</p>
        {qr && <img src={qr} alt="Door check-in QR code" className="my-3 h-56 w-56" />}
        <p className="text-xs">or type the code in your member app</p>
        <p className="font-mono text-3xl font-black tracking-[0.25em] text-strong">{gym.door_code}</p>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" loading={busy} onClick={async () => {
          if (!window.confirm('Make a new door code? The old poster stops working, so print the new one.')) return
          setBusy(true); try { patchGym({ door_code: await gymNewDoorCode() }); toast.ok('New door code made. Print the new poster.') } catch { toast.fail('Could not change the code. Try again.') } finally { setBusy(false) }
        }}>New code</Button>
        <Button variant="secondary" onClick={() => window.print()}><Icon name="printer" className="h-4 w-4" />Print poster</Button>
      </div>
    </Card>
  )
}
