import { Link } from 'react-router-dom'
import { LogoMark } from '../../components/brand'
import { Icon, type IconName } from '../../components/icons'
import { useAsync } from '../../components/ui'
import { listSaasPlans, type SaasPlan } from '../../lib/api'
import { PRODUCT } from '../../lib/gym'
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, themeStyle } from '../../lib/theme'

const WA = `https://wa.me/${PRODUCT.support.whatsapp}?text=${encodeURIComponent(`Hi, I want to know more about ${PRODUCT.name} for my gym.`)}`
const FALLBACK: SaasPlan[] = [
  { code: 'starter', name: 'Starter', price_usd: '15', max_members: 200, max_staff: 3, sort: 1 },
  { code: 'growth', name: 'Growth', price_usd: '25', max_members: 600, max_staff: 6, sort: 2 },
  { code: 'pro', name: 'Pro', price_usd: '40', max_members: null, max_staff: null, sort: 3 },
]

const PAINS: [string, string][] = [
  ['Members quietly stop paying', 'Nobody notices a membership ran out until weeks later. SimbaDesk lists who ends this week and who stopped coming, with the WhatsApp message already typed.'],
  ['The cash never quite adds up', 'Every payment gets a numbered receipt and every change is logged. You see cash and EcoCash totals for the day from anywhere.'],
  ['Enquiries go cold', 'People ask about a free trial on Instagram and never hear back. Your own join page collects them in one list so the desk replies fast.'],
]

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'users', title: 'Members & plans', text: 'Day passes to yearly plans. Who is paid up, who ends soon, who never paid.' },
  { icon: 'scan', title: 'Check-in in 2 seconds', text: 'Type a name or number, tap, done. Expired members are flagged at the door.' },
  { icon: 'tablet', title: 'Self check-in tablet', text: 'Members type their phone number at the door. No cards to print.' },
  { icon: 'whatsapp', title: 'WhatsApp follow-ups', text: 'Renewal reminders, win-backs, birthday wishes and review requests in one tap.' },
  { icon: 'link', title: 'Free-trial join page', text: 'Your own link for Instagram and WhatsApp status. Sign-ups land in your Leads.' },
  { icon: 'receipt', title: 'Receipts', text: 'Cash, EcoCash, OneMoney, InnBucks, bank or swipe. Print or send on WhatsApp.' },
  { icon: 'chart', title: 'Owner reports', text: 'Money in and out, profit, busiest hours and your most loyal members.' },
  { icon: 'shield', title: 'Staff roles', text: 'Trainers never see money. Front desk can’t delete payments. Everything is logged.' },
]

const STEPS: [string, string][] = [
  ['Sign up', 'Your gym name, a gym code and a password. Two minutes, no card.'],
  ['Add your plans', 'Day pass, weekly, monthly: your prices, your way. Pick your gym colours.'],
  ['Add members as they come', 'Register each member the next time they walk in. Give your staff their own logins.'],
]

const FAQ: [string, string][] = [
  ['Do I need a computer?', 'No. It works on any smartphone in the browser, and you can add it to your home screen like an app. A laptop or tablet at the desk works too.'],
  ['Do the WhatsApp messages cost extra?', 'No. Messages go from your gym’s own WhatsApp, one tap each. There is no bulk-messaging bill.'],
  ['How do I pay?', 'By EcoCash, in US dollars, every month, 3 months or 12 months (12 months gets 2 free). The first 14 days are free and need no payment.'],
  ['What happens if I stop paying?', 'You get 7 days’ grace, then the system goes read-only. Nothing is deleted: paying unlocks everything at once.'],
  ['Can my members see each other’s details?', 'No. Members only see your public join page. Each gym’s data is sealed off from every other gym.'],
]

/** SimbaDesk's public page for gym owners. */
export function LandingPage() {
  const plans = useAsync(listSaasPlans, [])
  const list = plans.data?.length ? plans.data : FALLBACK
  return (
    <div style={themeStyle(DEFAULT_PRIMARY, DEFAULT_SECONDARY)} className="min-h-full bg-white text-ink">
      <header className="pt-safe sticky top-0 z-20 border-b border-white/10 bg-brand/95 text-white backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <span className="flex items-center gap-2.5"><LogoMark className="h-9 w-9 !bg-white/10" /><span className="text-lg font-black tracking-tight">{PRODUCT.name}</span></span>
          <nav className="flex items-center gap-2">
            <a href="#pricing" className="hidden min-h-11 items-center px-3 text-sm font-semibold text-brand-muted hover:text-white sm:inline-flex">Pricing</a>
            <Link to="/login" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-bold text-white hover:bg-white/10">Sign in</Link>
            <Link to="/signup" className="inline-flex min-h-11 items-center rounded-xl bg-pop px-4 text-sm font-extrabold text-on-pop">Start free</Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden bg-brand text-white">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full border-[60px] border-pop/15" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-12 lg:grid-cols-[1.1fr,0.9fr] lg:pb-24 lg:pt-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-pop"><Icon name="dumbbell" className="h-4 w-4" />Made for gyms in Zimbabwe</p>
            <h1 className="mt-5 text-[40px] font-black leading-[1.02] tracking-tight sm:text-6xl">Keep members paying.<br /><span className="text-pop">Run the gym from your phone.</span></h1>
            <p className="mt-5 max-w-xl text-lg text-brand-muted">Members, payments, check-ins and the WhatsApp reminders that bring people back, in one simple app your front desk will actually use.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/signup" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-pop px-7 text-base font-extrabold text-on-pop shadow-[0_12px_30px_rgba(249,115,22,0.35)]">Start your 14 days free<Icon name="arrowRight" className="h-5 w-5" /></Link>
              <a href={WA} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-white/20 px-6 text-base font-bold text-white hover:bg-white/10"><Icon name="whatsapp" className="h-5 w-5" />Ask us on WhatsApp</a>
            </div>
            <p className="mt-4 text-sm text-brand-muted">No card needed · From ${Number(list[0].price_usd).toFixed(0)}/month after the trial · Pay by EcoCash</p>
          </div>
          <PhoneMock />
        </div>
        <div className="h-2 w-full bg-pop" aria-hidden="true" />
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="max-w-2xl text-3xl font-black tracking-tight text-strong sm:text-4xl">Most gyms don’t lose members at the door. They lose them in silence.</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {PAINS.map(([t, d]) => (
            <div key={t} className="rounded-[22px] border border-[#EAF0F7] bg-surface p-6">
              <p className="text-lg font-extrabold text-strong">{t}</p>
              <p className="mt-2 text-[15px] leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-surface py-16">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-black tracking-tight text-strong sm:text-4xl">Everything the front desk needs</h2>
          <p className="mt-2 max-w-2xl text-[15px]">Built around how gyms here really work: cash and EcoCash, WhatsApp, and staff sharing one phone at the desk.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-[20px] bg-white p-5 shadow-[0_1px_2px_rgba(14,27,46,0.05)]">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-pop"><Icon name={f.icon} className="h-5 w-5" /></span>
                <p className="mt-4 font-extrabold text-strong">{f.title}</p>
                <p className="mt-1 text-sm leading-relaxed">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-3xl font-black tracking-tight text-strong sm:text-4xl">Up and running today</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="rounded-[22px] border border-[#EAF0F7] p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-pop text-lg font-black text-on-pop">{i + 1}</span>
              <p className="mt-4 text-lg font-extrabold text-strong">{t}</p>
              <p className="mt-1 text-[15px]">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="pricing" className="bg-brand py-16 text-white">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-black tracking-tight sm:text-4xl">Simple pricing in US dollars</h2>
          <p className="mt-2 text-brand-muted">Less than one member’s monthly fee. 14 days free on every plan.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {list.map((p) => {
              const best = p.code === 'growth'
              return (
                <div key={p.code} className={`relative rounded-[24px] p-6 ${best ? 'bg-white text-ink shadow-2xl' : 'bg-white/[0.06] ring-1 ring-white/15'}`}>
                  {best && <span className="absolute -top-3 left-6 rounded-full bg-pop px-3 py-1 text-xs font-extrabold text-on-pop">Most gyms pick this</span>}
                  <p className={`text-lg font-extrabold ${best ? 'text-strong' : ''}`}>{p.name}</p>
                  <p className={`mt-2 text-5xl font-black tracking-tight ${best ? 'text-strong' : ''}`}>${Number(p.price_usd).toFixed(0)}<span className={`text-base font-semibold ${best ? 'text-ink' : 'text-brand-muted'}`}>/month</span></p>
                  <ul className={`mt-5 flex flex-col gap-2 text-sm ${best ? '' : 'text-brand-muted'}`}>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-pop" />{p.max_members == null ? 'Unlimited members' : `Up to ${p.max_members} members`}</li>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-pop" />{p.max_staff == null ? 'Unlimited staff logins' : `${p.max_staff} staff logins`}</li>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-pop" />Every feature included</li>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-pop" />12 months for the price of 10</li>
                  </ul>
                  <Link to="/signup" className={`mt-6 flex min-h-12 items-center justify-center rounded-2xl text-sm font-extrabold ${best ? 'bg-brand text-white' : 'bg-white text-brand'}`}>Start free</Link>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 py-16">
        <h2 className="text-3xl font-black tracking-tight text-strong">Questions</h2>
        <div className="mt-6 flex flex-col gap-2">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group rounded-[18px] border border-[#EAF0F7] bg-white">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 font-bold text-strong">{q}<Icon name="chevronRight" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" /></summary>
              <p className="px-5 pb-5 text-[15px] leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-center rounded-[26px] bg-surface p-8 text-center">
          <p className="text-2xl font-black text-strong">Ready when you are</p>
          <p className="mt-2 max-w-md">Set it up in the time it takes to drink a protein shake. If you get stuck, a real person helps on WhatsApp.</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/signup" className="inline-flex min-h-14 items-center justify-center rounded-2xl bg-brand px-7 font-extrabold text-white">Start your 14 days free</Link>
            <a href={WA} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-[#1FA855] px-6 font-bold text-white"><Icon name="whatsapp" className="h-5 w-5" />{PRODUCT.support.phone}</a>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#EAF0F7] px-5 py-8 text-center text-sm">
        <p className="font-bold text-strong">{PRODUCT.name}</p>
        <p className="mt-1">By Libz Enterprises, Bindura · <a className="underline" href={`mailto:${PRODUCT.support.email}`}>{PRODUCT.support.email}</a></p>
      </footer>
    </div>
  )
}

/** A drawing of the follow-up screen: the thing that sells it. */
function PhoneMock() {
  const rows: [string, string, string][] = [['Tendai M.', 'Monthly ends Fri', 'bg-warn-bg text-warn'], ['Rudo C.', 'Not seen for 9 days', 'bg-pop-soft text-pop-ink'], ['Kuda N.', 'Ended 3 days ago', 'bg-bad-bg text-bad'], ['Farai Z.', 'New lead · Instagram', 'bg-ok-bg text-ok']]
  return (
    <div className="mx-auto w-full max-w-[330px] rotate-[2deg] rounded-[38px] border-[10px] border-[#0B0F19] bg-[#0B0F19] shadow-[0_40px_80px_rgba(0,0,0,0.45)]" aria-hidden="true">
      <div className="overflow-hidden rounded-[28px] bg-surface text-ink">
        <div className="flex items-center gap-2 border-b-[3px] border-pop bg-brand px-4 py-3 text-white">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pop text-on-pop"><Icon name="dumbbell" className="h-4 w-4" /></span>
          <span className="text-sm font-black tracking-[0.2em]">IRON</span>
        </div>
        <div className="p-3">
          <p className="text-[15px] font-extrabold text-strong">WhatsApp follow-ups</p>
          <p className="text-[11px]">7 messages to send today</p>
          <ul className="mt-3 flex flex-col gap-2">
            {rows.map(([n, l, tone]) => (
              <li key={n} className="flex items-center gap-2 rounded-xl bg-white p-2.5 shadow-[0_1px_2px_rgba(14,27,46,0.06)]">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand">{n.split(' ').map((w) => w[0]).join('')}</span>
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold text-strong">{n}</span><span className={`mt-0.5 inline-block rounded-full px-1.5 text-[10px] font-semibold ${tone}`}>{l}</span></span>
                <span className="flex items-center gap-1 rounded-lg bg-[#1FA855] px-2 py-1.5 text-[11px] font-bold text-white"><Icon name="whatsapp" className="h-3.5 w-3.5" />Send</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[['86', 'Paid up'], ['31', 'In today'], ['$240', 'Today']].map(([v, l]) => <div key={l} className="rounded-lg bg-white py-2"><p className="text-sm font-extrabold text-strong">{v}</p><p className="text-[10px]">{l}</p></div>)}
          </div>
        </div>
      </div>
    </div>
  )
}
