import { createContext, Suspense, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { followupQueue, platformPendingPayments } from '../lib/api'
import { useGym } from '../lib/gym'
import { ROLE_NAME, type AppRole, type FollowupQueue } from '../lib/types'
import { useOnline, Modal, Button, Loading } from './ui'
import { Icon, type IconName } from './icons'
import { LogoMark } from './brand'
import { PlanBanner } from './PlanBanner'

interface Item { to: string; label: string; short?: string; icon: IconName; primary?: boolean; badge?: 'followups' | 'platform' }
interface Section { title: string; items: Item[] }

const today: Item[] = [
  { to: '/', label: 'Home', icon: 'home', primary: true },
  { to: '/checkin', label: 'Check-in', icon: 'scan', primary: true },
  { to: '/members', label: 'Members', icon: 'users', primary: true },
  { to: '/followups', label: 'WhatsApp follow-ups', short: 'WhatsApp', icon: 'whatsapp', primary: true, badge: 'followups' },
]
const people: Section = { title: 'Members', items: [
  { to: '/members/new', label: 'Add member', icon: 'userPlus' },
  { to: '/leads', label: 'Leads & free trials', icon: 'megaphone' },
  { to: '/kiosk', label: 'Check-in kiosk', icon: 'tablet' },
] }
const you: Section = { title: 'You', items: [{ to: '/help', label: 'Help', icon: 'help' }, { to: '/account', label: 'My account', icon: 'shield' }] }

// Each role gets a short, grouped menu. `primary` items sit in the phone's bottom bar.
const NAV: Record<AppRole, Section[]> = {
  owner: [
    { title: 'Today', items: today }, people,
    { title: 'Money', items: [{ to: '/payments', label: 'Payments', icon: 'dollar' }, { to: '/expenses', label: 'Expenses', icon: 'wallet' }, { to: '/reports', label: 'Reports', icon: 'chart' }] },
    { title: 'Gym', items: [{ to: '/plans', label: 'Membership plans', icon: 'tag' }, { to: '/staff', label: 'Staff logins', icon: 'users' }, { to: '/settings', label: 'Gym settings', icon: 'settings' }, { to: '/billing', label: 'SimbaDesk plan', icon: 'wallet' }, { to: '/activity', label: 'Activity log', icon: 'list' }] },
    you,
  ],
  admin: [
    { title: 'Today', items: today }, people,
    { title: 'Money', items: [{ to: '/payments', label: 'Payments', icon: 'dollar' }, { to: '/expenses', label: 'Expenses', icon: 'wallet' }, { to: '/reports', label: 'Reports', icon: 'chart' }] },
    { title: 'Gym', items: [{ to: '/plans', label: 'Membership plans', icon: 'tag' }, { to: '/staff', label: 'Staff logins', icon: 'users' }, { to: '/settings', label: 'Gym settings', icon: 'settings' }, { to: '/billing', label: 'SimbaDesk plan', icon: 'wallet' }, { to: '/activity', label: 'Activity log', icon: 'list' }] },
    you,
  ],
  trainer: [{ title: 'Today', items: today }, people, you],
}

// ------------------------------------------------------------------ how many WhatsApp messages are due today
const queueSize = (q: FollowupQueue | null) => (q ? q.expiring.length + q.expired.length + q.inactive.length + q.welcome.length + q.day7.length + q.review.length + q.birthday.length + q.leads.length + q.trials.length : 0)
const QueueCtx = createContext<{ count: number; refresh: () => void }>({ count: 0, refresh: () => {} })
export const useFollowupCount = () => useContext(QueueCtx)
function QueueProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0)
  const refresh = useCallback(() => { void followupQueue().then((q) => setCount(queueSize(q))).catch(() => {}) }, [])
  useEffect(() => {
    refresh()
    const t = window.setInterval(refresh, 180_000)
    const on = () => window.setTimeout(refresh, 400)
    window.addEventListener('sd:followup-sent', on)
    return () => { window.clearInterval(t); window.removeEventListener('sd:followup-sent', on) }
  }, [refresh])
  return <QueueCtx.Provider value={{ count, refresh }}>{children}</QueueCtx.Provider>
}

export function Layout() {
  return <QueueProvider><Shell /></QueueProvider>
}

const sideCls = ({ isActive }: { isActive: boolean }) =>
  `relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${isActive ? 'bg-brand-soft font-semibold text-brand before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-pop' : 'text-[#44546B] hover:bg-surface hover:text-strong'}`

function Shell() {
  const { profile, signOut, isPlatformAdmin } = useAuth()
  const gym = useGym()
  const online = useOnline()
  const { count } = useFollowupCount()
  const [more, setMore] = useState(false)
  const [pending, setPending] = useState(0)
  // the SimbaDesk team sees how many EcoCash payments are waiting for them
  useEffect(() => {
    if (!isPlatformAdmin) return
    const load = () => { void platformPendingPayments().then((r) => setPending(r.length)).catch(() => {}) }
    load(); const t = window.setInterval(load, 60_000); return () => window.clearInterval(t)
  }, [isPlatformAdmin])
  if (!profile) return null
  const sections = isPlatformAdmin ? [...NAV[profile.role], { title: 'SimbaDesk team', items: [{ to: '/platform', label: 'Gyms & payments', icon: 'shield' as IconName, badge: 'platform' as const }] }] : NAV[profile.role]
  const all = sections.flatMap((x) => x.items)
  const primary = all.filter((i) => i.primary)
  const initial = profile.full_name.trim().charAt(0).toUpperCase()
  const name = gym?.name ?? 'Your gym'
  const badgeOf = (i: Item) => (i.badge === 'followups' ? count : i.badge === 'platform' ? pending : 0)

  const pill = (n: number, inline?: boolean) => !n ? null : inline
    ? <span className="ml-auto rounded-full bg-[#1FA855] px-2 py-0.5 text-xs font-bold text-white">{n > 99 ? '99+' : n}</span>
    : <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1FA855] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">{n > 99 ? '99+' : n}</span>

  return (
    <div className="flex min-h-full bg-surface">
      {/* computer: a clean white sidebar, grouped */}
      <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col border-r border-[#E3E9F2] bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-[#EEF2F7] px-5 py-4">
          <LogoMark className="h-10 w-10" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-extrabold text-strong">{name}</span>
            <span className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold text-ink"><span className="h-2 w-2 rounded-full bg-pop" />{ROLE_NAME[profile.role]}</span>
          </span>
        </div>
        <nav className="-mr-1 flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4 pr-1 pt-4" aria-label="Main navigation">
          {sections.map((sec) => (
            <div key={sec.title}>
              <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A97AA]">{sec.title}</p>
              <div className="flex flex-col gap-0.5">
                {sec.items.map((i) => (
                  <NavLink key={i.to} to={i.to} end className={sideCls}>
                    <Icon name={i.icon} className="h-[18px] w-[18px]" />{i.label}{pill(badgeOf(i), true)}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-3 border-t border-[#EEF2F7] px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft font-bold text-brand" aria-hidden="true">{initial}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-strong">{profile.full_name}</p><p className="text-xs text-ink">{ROLE_NAME[profile.role]}</p></div>
          <button onClick={() => void signOut()} aria-label="Sign out" className="flex h-10 w-10 items-center justify-center rounded-lg text-ink hover:bg-surface hover:text-bad"><Icon name="logout" className="h-5 w-5" /></button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* phone: a light top bar with the gym's mark */}
        <header className="pt-safe sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#E3E9F2] bg-white/95 px-4 pb-2.5 backdrop-blur lg:hidden">
          <span className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="h-9 w-9" />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-extrabold leading-tight text-strong">{name}</span>
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink"><span className="h-1.5 w-1.5 rounded-full bg-pop" />{ROLE_NAME[profile.role]}</span>
            </span>
          </span>
          <button type="button" onClick={() => setMore(true)} aria-label="Open menu and account" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">{initial}</button>
        </header>
        {!online && <div role="alert" className="bg-warn-bg px-4 py-2 text-center text-sm font-medium text-warn">You are offline. Showing the last saved copy; changes need the network.</div>}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-28 sm:p-6 lg:p-8"><PlanBanner /><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
      </div>

      {/* phone: bottom bar */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 flex border-t border-[#E3E9F2] bg-white/95 px-1 backdrop-blur lg:hidden" aria-label="Main navigation">
        {primary.map((i) => (
          <NavLink key={i.to} to={i.to} end className={({ isActive }) => `flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${isActive ? 'text-brand' : 'text-[#7A889C]'}`}>
            {({ isActive }) => (
              <>
                <span className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors ${isActive ? 'bg-brand-soft' : ''}`}><Icon name={i.icon} className="h-[22px] w-[22px]" />{pill(badgeOf(i))}</span>
                {i.short ?? i.label}
              </>
            )}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className="flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#7A889C]">
          <span className="relative flex h-8 w-14 items-center justify-center"><Icon name="more" className="h-[22px] w-[22px]" />{pending > 0 && <span className="absolute -right-1 -top-0.5 h-3 w-3 rounded-full bg-[#C62828] ring-2 ring-white" />}</span>Menu
        </button>
      </nav>

      {more && (
        <Modal title="Menu" onClose={() => setMore(false)}>
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-surface p-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand font-bold text-white" aria-hidden="true">{initial}</span>
            <div className="min-w-0 flex-1"><p className="truncate font-bold text-strong">{profile.full_name}</p><p className="text-xs">{ROLE_NAME[profile.role]} · {name}</p></div>
          </div>
          <div className="flex flex-col gap-4">
            {sections.map((sec) => {
              const items = sec.items.filter((i) => !i.primary)
              if (!items.length) return null
              return (
                <div key={sec.title}>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A97AA]">{sec.title}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {items.map((i) => (
                      <NavLink key={i.to} to={i.to} onClick={() => setMore(false)} className={({ isActive }) => `relative flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3 text-sm font-semibold ${isActive ? 'border-brand/30 bg-brand-soft text-brand' : 'border-[#E3E9F2] bg-white text-strong hover:bg-surface'}`}>
                        <Icon name={i.icon} className="h-[18px] w-[18px] shrink-0 text-brand" /><span className="min-w-0 leading-tight">{i.label}</span>{pill(badgeOf(i), true)}
                      </NavLink>
                    ))}
                  </div>
                </div>
              )
            })}
            <Button variant="secondary" onClick={() => void signOut()}><Icon name="logout" className="h-4 w-4" />Sign out</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
