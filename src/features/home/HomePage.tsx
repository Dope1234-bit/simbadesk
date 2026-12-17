import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Icon, type IconName } from '../../components/icons'
import { Avatar } from '../../components/brand'
import { useFollowupCount } from '../../components/Layout'
import { Stat } from '../../components/member'
import { PlanCard } from '../../components/PlanBanner'
import { Card, ErrorBox, Loading, useAsync } from '../../components/ui'
import { checkinsOn, gymDashboard } from '../../lib/api'
import { dateOnly, money, timeOnly } from '../../lib/format'
import { useGym } from '../../lib/gym'
import { SetupReminder } from '../signup/GymSetupPage'

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

export function HomePage() {
  const { profile } = useAuth()
  const gym = useGym()
  const { count } = useFollowupCount()
  const dash = useAsync(gymDashboard, [])
  const today = dash.data?.today
  const visits = useAsync(() => (today ? checkinsOn(today) : Promise.resolve([])), [today])
  const manager = profile?.role === 'owner' || profile?.role === 'admin'
  const d = dash.data
  const first = profile?.full_name.split(' ')[0] ?? ''

  return (
    <div className="flex flex-col gap-5">
      <div className="relative overflow-hidden rounded-[22px] bg-brand p-5 text-white shadow-[0_12px_30px_rgba(15,23,42,0.18)]">
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full border-[26px] border-pop/20" aria-hidden="true" />
        <p className="text-sm text-brand-muted">{dateOnly(today ?? new Date().toISOString())}</p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight">{greet()}, {first}</h1>
        <p className="mt-1 text-sm text-brand-muted">{gym?.name}</p>
        <div className="relative mt-4 grid grid-cols-3 gap-2">
          <Quick to="/checkin" icon="scan" label="Check in" />
          <Quick to="/members/new" icon="userPlus" label="Add member" />
          <Quick to="/followups" icon="whatsapp" label={count ? `${count} to send` : 'WhatsApp'} hot={count > 0} />
        </div>
        <div className="absolute bottom-0 left-0 h-1 w-full bg-pop" aria-hidden="true" />
      </div>

      {manager && <SetupReminder />}
      {manager && <PlanCard />}

      {dash.loading && !d ? <Loading /> : dash.error ? <ErrorBox error={dash.error} onRetry={dash.reload} /> : d && (
        <>
          <section aria-label="Today at the gym" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Paid members" value={d.paid} hint={`${d.members} on file`} to="/members?filter=active" />
            <Stat label="In today" value={d.checkins_today} hint={`${d.checkins_7d} this week`} to="/checkin" tone="brand" />
            <Stat label="Ending this week" value={d.expiring_7d} hint="Remind them to renew" tone={d.expiring_7d ? 'warn' : 'plain'} to="/members?filter=expiring" />
            <Stat label="Lapsed (30 days)" value={d.expired_30d} hint="Win them back" tone={d.expired_30d ? 'bad' : 'plain'} to="/members?filter=expired" />
            {d.money && <Stat label="Money in today" value={money(d.money.today)} to="/payments" />}
            {d.money && <Stat label="This month" value={money(d.money.month)} hint={`Last month ${money(d.money.last_month)}`} to="/reports" />}
            <Stat label="New this month" value={d.new_this_month} hint={d.money ? `${d.money.renewals_month} renewals` : undefined} />
            <Stat label="New leads" value={d.leads_new} hint={d.trials_upcoming ? `${d.trials_upcoming} trials this week` : 'Free-trial requests'} to="/leads" />
          </section>

          {count > 0 && (
            <Link to="/followups" className="flex items-center gap-3 rounded-2xl border border-[#1FA855]/30 bg-[#EAF8EF] p-4 transition-shadow hover:shadow-md">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1FA855] text-white"><Icon name="whatsapp" className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1"><span className="block font-bold text-strong">{count} WhatsApp message{count === 1 ? '' : 's'} to send today</span><span className="block text-sm">Renewal reminders, new leads, welcomes{d.birthdays_today ? ' and birthdays' : ''}. One tap each.</span></span>
              <Icon name="chevronRight" className="h-5 w-5 text-[#1FA855]" />
            </Link>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-bold text-strong">Check-ins, last 7 days</h2>
              <WeekBars data={d.by_day} />
            </Card>
            <Card>
              <div className="mb-2 flex items-center justify-between"><h2 className="font-bold text-strong">In the gym today</h2><Link to="/checkin" className="text-sm font-bold text-brand">Check in</Link></div>
              {visits.loading && !visits.data ? <Loading /> : !visits.data?.length ? <p className="py-4 text-sm">Nobody checked in yet today.</p> : (
                <ul className="divide-y divide-[#EEF2F7]">
                  {visits.data.slice(0, 8).map((c) => (
                    <li key={c.id}><Link to={`/members/${c.member_id}`} className="flex min-h-12 items-center gap-3 py-1.5">
                      <Avatar name={c.members?.full_name ?? '?'} className="h-9 w-9 text-xs" />
                      <span className="min-w-0 flex-1 truncate font-semibold text-strong">{c.members?.full_name}</span>
                      {c.unpaid && <span className="rounded-full bg-bad-bg px-2 py-0.5 text-[11px] font-bold text-bad">Unpaid</span>}
                      <span className="text-xs">{timeOnly(c.checked_in_at)}</span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

function Quick({ to, icon, label, hot }: { to: string; icon: IconName; label: string; hot?: boolean }) {
  return (
    <Link to={to} className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl text-center text-xs font-bold transition-transform active:scale-95 ${hot ? 'bg-pop text-on-pop' : 'bg-white/10 text-white hover:bg-white/15'}`}>
      <Icon name={icon} className="h-6 w-6" />{label}
    </Link>
  )
}

/** Seven small bars, today on the right. */
export function WeekBars({ data }: { data: { day: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((x) => x.n))
  return (
    <div className="flex h-36 items-end gap-2" role="img" aria-label={`Check-ins: ${data.map((x) => `${x.n} on ${x.day}`).join(', ')}`}>
      {data.map((x, i) => (
        <div key={x.day} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[11px] font-bold text-strong">{x.n || ''}</span>
          <div className={`w-full rounded-t-lg ${i === data.length - 1 ? 'bg-pop' : 'bg-brand'}`} style={{ height: `${Math.max(4, (x.n / max) * 96)}px` }} />
          <span className="text-[11px]">{new Date(`${x.day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}</span>
        </div>
      ))}
    </div>
  )
}
