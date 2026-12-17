import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Spinner } from '../../components/ui'
import { publicGym, publicJoin, type PublicGym } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { durationLabel, money } from '../../lib/format'
import { PRODUCT, waLink } from '../../lib/gym'
import { themeStyle } from '../../lib/theme'

/** A gym's public page: who they are, what they charge, and a free-trial sign-up that lands in the gym's Leads. */
export function JoinPage() {
  const { code = '' } = useParams()
  const [gym, setGym] = useState<PublicGym | null | undefined>(undefined)
  const [f, setF] = useState({ full_name: '', phone: '', goal: '', preferred_time: '', notes: '', website: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  useEffect(() => { publicGym(code).then(setGym).catch(() => setGym(null)) }, [code])
  useEffect(() => { if (gym) document.title = `${gym.name} · Free trial` }, [gym])

  if (gym === undefined) return <div className="flex min-h-full items-center justify-center"><Spinner /></div>
  if (gym === null) return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center p-6 text-center">
      <h1 className="text-2xl font-extrabold text-strong">Gym not found</h1>
      <p className="mt-2">Check the link you were sent.</p>
    </div>
  )
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  const ok = f.full_name.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 9
  const chip = (on: boolean) => `min-h-11 rounded-xl border-2 px-3 text-sm font-semibold transition-colors ${on ? 'border-brand bg-brand text-white' : 'border-[#E3E9F2] bg-white text-strong'}`
  const helloText = `Hi ${gym.name}, I just booked a free trial on your page. My name is ${f.full_name.trim() || '…'}.`

  return (
    <div style={themeStyle(gym.brand_color, gym.brand_color_2 ?? gym.brand_color)} className="min-h-full bg-surface text-ink">
      <header className="relative overflow-hidden bg-brand px-5 pb-10 pt-12 text-white">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full border-[36px] border-pop/20" aria-hidden="true" />
        <div className="relative mx-auto max-w-md">
          <span className="inline-flex items-center gap-2 rounded-full bg-pop px-3 py-1 text-xs font-extrabold uppercase tracking-[0.12em] text-on-pop"><Icon name="dumbbell" className="h-4 w-4" />Free trial</span>
          <h1 className="mt-4 text-[34px] font-black leading-[1.05] tracking-tight">{gym.name}</h1>
          {gym.tagline && <p className="mt-2 text-lg text-brand-muted">{gym.tagline}</p>}
          <div className="mt-4 flex flex-col gap-1 text-sm text-brand-muted">
            {(gym.address || gym.city) && <span className="flex items-center gap-2"><Icon name="home" className="h-4 w-4 shrink-0" />{[gym.address, gym.city].filter(Boolean).join(', ')}</span>}
            {gym.opening_hours && <span className="flex items-center gap-2"><Icon name="clock" className="h-4 w-4 shrink-0" />{gym.opening_hours}</span>}
          </div>
        </div>
        <div className="absolute bottom-0 left-0 h-1.5 w-full bg-pop" aria-hidden="true" />
      </header>

      <main className="mx-auto -mt-4 flex max-w-md flex-col gap-4 px-4 pb-10">
        <section className="rounded-[22px] bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.08)]">
          {done ? (
            <div className="flex flex-col items-center py-4 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ok text-white"><Icon name="check" className="h-9 w-9" /></span>
              <h2 className="mt-4 text-2xl font-extrabold text-strong">You’re on the list!</h2>
              <p className="mt-2">{gym.name} will WhatsApp you to set up your free session.</p>
              {gym.phone && <a href={waLink(gym.phone, helloText)} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#1FA855] px-5 font-bold text-white"><Icon name="whatsapp" className="h-5 w-5" />Message the gym now</a>}
            </div>
          ) : !gym.accepting ? (
            <div className="py-2 text-center">
              <h2 className="text-xl font-extrabold text-strong">Online sign-up is paused</h2>
              <p className="mt-2 text-sm">Message the gym directly to book your trial.</p>
              {gym.phone && <a href={waLink(gym.phone, `Hi ${gym.name}, I would like to book a free trial.`)} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#1FA855] px-5 font-bold text-white"><Icon name="whatsapp" className="h-5 w-5" />WhatsApp the gym</a>}
            </div>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={async (e) => {
              e.preventDefault(); if (!ok) return
              setBusy(true); setErr(null)
              try { await publicJoin(code, f); setDone(true) } catch (x) { setErr(describeError(x)) } finally { setBusy(false) }
            }}>
              <div><h2 className="text-xl font-extrabold text-strong">Book your free session</h2><p className="text-sm">Leave your details and the gym will WhatsApp you.</p></div>
              <label className="flex flex-col gap-1.5"><span className="text-[13px] font-semibold text-[#34445C]">Your name</span>
                <input className="min-h-12 rounded-xl border-[1.5px] border-[#DCE4EF] bg-[#F8FAFD] px-3.5 text-base text-strong focus:border-brand focus:bg-white focus:outline-none" autoComplete="name" maxLength={80} value={f.full_name} onChange={set('full_name')} />
              </label>
              <label className="flex flex-col gap-1.5"><span className="text-[13px] font-semibold text-[#34445C]">WhatsApp number</span>
                <input className="min-h-12 rounded-xl border-[1.5px] border-[#DCE4EF] bg-[#F8FAFD] px-3.5 text-base text-strong focus:border-brand focus:bg-white focus:outline-none" type="tel" inputMode="tel" autoComplete="tel" placeholder="0771 234 567" maxLength={20} value={f.phone} onChange={set('phone')} />
              </label>
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-[#34445C]">Your goal</p>
                <div className="flex flex-wrap gap-2">{[['lose_weight', 'Lose weight'], ['build_muscle', 'Build muscle'], ['get_fitter', 'Get fitter']].map(([v, l]) => <button key={v} type="button" className={chip(f.goal === v)} onClick={() => setF({ ...f, goal: f.goal === v ? '' : v })}>{l}</button>)}</div>
              </div>
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-[#34445C]">Best time to train</p>
                <div className="flex flex-wrap gap-2">{[['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']].map(([v, l]) => <button key={v} type="button" className={chip(f.preferred_time === v)} onClick={() => setF({ ...f, preferred_time: f.preferred_time === v ? '' : v })}>{l}</button>)}</div>
              </div>
              <label className="flex flex-col gap-1.5"><span className="text-[13px] font-semibold text-[#34445C]">Anything else? (optional)</span>
                <textarea className="min-h-20 rounded-xl border-[1.5px] border-[#DCE4EF] bg-[#F8FAFD] px-3.5 py-2 text-base text-strong focus:border-brand focus:bg-white focus:outline-none" maxLength={300} value={f.notes} onChange={set('notes')} />
              </label>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} className="absolute -left-[9999px] h-0 w-0 opacity-0" aria-hidden="true" />
              {err && <p role="alert" className="rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{err}</p>}
              <button type="submit" disabled={!ok || busy} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-brand text-base font-extrabold text-white shadow-lg active:scale-[0.98] disabled:bg-[#C9D3E0] disabled:shadow-none">
                {busy ? <Spinner small /> : <>Book my free trial<Icon name="arrowRight" className="h-5 w-5" /></>}
              </button>
            </form>
          )}
        </section>

        {gym.plans.length > 0 && (
          <section className="rounded-[22px] bg-white p-5">
            <h2 className="mb-3 text-lg font-extrabold text-strong">Memberships</h2>
            <ul className="divide-y divide-[#EEF2F7]">
              {gym.plans.map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0"><span className="block font-bold text-strong">{p.name}</span><span className="block text-xs">{p.description ?? durationLabel(p.duration_value, p.duration_unit)}</span></span>
                  <span className="shrink-0 text-lg font-extrabold text-brand">{money(p.price, gym.currency)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-center text-xs text-[#8A97AA]">Powered by {PRODUCT.name}</p>
      </main>
    </div>
  )
}
