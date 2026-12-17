import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../../components/icons'
import { memberMessage, WaButton } from '../../components/member'
import { ErrorBox, Loading, PageTitle, useAsync } from '../../components/ui'
import { followupQueue, logFollowup } from '../../lib/api'
import { dateOnly, dateShort } from '../../lib/format'
import { fillTemplate, templateText, useGym } from '../../lib/gym'
import { GOAL_LABEL, SOURCE_LABEL, type QueueLead, type QueueMember } from '../../lib/types'

/**
 * The WhatsApp follow-up list: who to message today and why. Each message is typed in already; one tap opens WhatsApp.
 * This is what keeps members paying: renewal reminders, win-backs, a nudge when someone stops coming, fast replies to leads.
 */
export function FollowUpsPage() {
  const gym = useGym()
  const q = useAsync(followupQueue, [])
  const [done, setDone] = useState<Set<string>>(new Set())
  const mark = (k: string) => setDone((s) => new Set(s).add(k))
  const d = q.data

  if (q.loading && !d) return <Loading />
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />
  if (!d) return null
  const memberItems = (list: QueueMember[], kind: string, line: (m: QueueMember) => string, text: (m: QueueMember) => string) =>
    list.filter((m) => !done.has(`${kind}:${m.id}`)).map((m) => (
      <Row key={m.id} name={m.full_name} to={`/members/${m.id}`} line={line(m)}
        send={<WaButton compact phone={m.phone} kind={kind} memberId={m.id} text={text(m)} onSent={() => mark(`${kind}:${m.id}`)}>Send</WaButton>}
        onSkip={() => { mark(`${kind}:${m.id}`); void logFollowup(kind, m.id).catch(() => {}) }} />
    ))
  const leadItems = (list: QueueLead[], kind: 'lead' | 'trial', line: (l: QueueLead) => string, text: (l: QueueLead) => string) =>
    list.filter((l) => !done.has(`${kind}:${l.id}`)).map((l) => (
      <Row key={l.id} name={l.full_name} to="/leads" line={line(l)}
        send={<WaButton compact phone={l.phone} kind={kind} leadId={l.id} text={text(l)} onSent={() => mark(`${kind}:${l.id}`)}>Send</WaButton>}
        onSkip={() => { mark(`${kind}:${l.id}`); void logFollowup(kind, null, l.id).catch(() => {}) }} />
    ))

  const sections: { key: string; title: string; why: string; icon: IconName; tone: string; items: ReactNode[] }[] = [
    { key: 'leads', title: 'New leads: reply fast', why: 'People who asked about a free trial. A reply in the first hour wins most of them.', icon: 'megaphone', tone: 'bg-[#EAF8EF] text-[#178C46]',
      items: leadItems(d.leads, 'lead', (l) => [l.goal ? GOAL_LABEL[l.goal] : null, l.preferred_time ? `prefers ${l.preferred_time}` : null, l.source ? SOURCE_LABEL[l.source] : null].filter(Boolean).join(' · ') || 'New lead',
        (l) => fillTemplate(templateText('lead'), { name: l.full_name })) },
    { key: 'trials', title: 'Free trials today or tomorrow', why: 'A reminder doubles the number who actually turn up.', icon: 'calendar', tone: 'bg-brand-soft text-brand',
      items: leadItems(d.trials, 'trial', (l) => `Trial on ${dateOnly(l.trial_on)}`, (l) => fillTemplate(templateText('trial'), { name: l.full_name, date: dateOnly(l.trial_on) })) },
    { key: 'expiring', title: 'Membership ending soon', why: 'Ends in the next 3 days. Remind them before they lapse.', icon: 'clock', tone: 'bg-warn-bg text-warn',
      items: memberItems(d.expiring, 'expiring', (m) => `${m.last_plan ?? 'Membership'} ends ${dateShort(m.expires_on)}`, (m) => memberMessage('expiring', m)) },
    { key: 'expired', title: 'Ended: win them back', why: 'Membership ran out in the last 30 days.', icon: 'refresh', tone: 'bg-bad-bg text-bad',
      items: memberItems(d.expired, 'expired', (m) => `Ended ${dateShort(m.expires_on)}`, (m) => memberMessage('expired', m)) },
    { key: 'inactive', title: 'Paying but not coming', why: 'No check-in for 7+ days. People who stop coming stop paying.', icon: 'flame', tone: 'bg-pop-soft text-pop-ink',
      items: memberItems(d.inactive, 'inactive', (m) => `Not seen for ${m.days} days`, (m) => memberMessage('inactive', m, { days: m.days })) },
    { key: 'welcome', title: 'Welcome new members', why: 'Joined in the last 3 days.', icon: 'userPlus', tone: 'bg-ok-bg text-ok',
      items: memberItems(d.welcome, 'welcome', (m) => `Joined ${dateShort(m.joined_on)}`, (m) => memberMessage('welcome', m)) },
    { key: 'day7', title: 'One week in', why: 'A quick "how is it going?" in week one keeps beginners coming.', icon: 'chat', tone: 'bg-brand-soft text-brand',
      items: memberItems(d.day7, 'day7', (m) => `Joined ${dateShort(m.joined_on)}`, (m) => memberMessage('day7', m)) },
    { key: 'birthday', title: 'Birthdays today', why: 'A small thing members remember.', icon: 'gift', tone: 'bg-[#FDE3EF] text-[#9D174D]',
      items: memberItems(d.birthday, 'birthday', () => 'Birthday today', (m) => memberMessage('birthday', m)) },
    { key: 'review', title: 'Ask for a Google review', why: 'Loyal members with 8+ visits. Reviews bring new members.', icon: 'star', tone: 'bg-pop-soft text-pop-ink',
      items: memberItems(d.review, 'review', (m) => `${m.visits} visits`, (m) => memberMessage('review', m)) },
  ]
  const total = sections.reduce((n, s) => n + s.items.length, 0)

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="WhatsApp follow-ups" subtitle={total ? `${total} message${total === 1 ? '' : 's'} to send today. One tap each: WhatsApp opens with the message ready.` : undefined} />
      {!gym?.review_link && <p className="mb-4 rounded-xl bg-surface p-3 text-xs">Tip: add your Google review link in <Link to="/settings" className="font-bold text-brand underline">Gym settings</Link> to start asking loyal members for reviews.</p>}
      {total === 0 ? (
        <div className="flex flex-col items-center rounded-[20px] border border-[#EAF0F7] bg-white p-10 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ok-bg text-ok"><Icon name="check" className="h-8 w-8" /></span>
          <p className="mt-4 text-lg font-extrabold text-strong">All caught up</p>
          <p className="mt-1 text-sm">Nobody to message right now. New reminders appear here as memberships end and leads come in.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {sections.filter((s) => s.items.length).map((s) => (
            <section key={s.key} className="overflow-hidden rounded-[18px] border border-[#EAF0F7] bg-white">
              <header className="flex items-start gap-3 border-b border-[#EEF2F7] p-4">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${s.tone}`}><Icon name={s.icon} className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-bold text-strong">{s.title}<span className="rounded-full bg-surface px-2 py-0.5 text-xs">{s.items.length}</span></span><span className="block text-xs">{s.why}</span></span>
              </header>
              <ul>{s.items}</ul>
            </section>
          ))}
        </div>
      )}
      <p className="mt-6 text-xs">Change the wording of every message in <Link to="/settings" className="font-semibold text-brand underline">Gym settings</Link>. Messages are sent from your own WhatsApp, so they cost nothing extra.</p>
    </div>
  )
}

function Row({ name, line, to, send, onSkip }: { name: string; line: string; to: string; send: ReactNode; onSkip: () => void }) {
  return (
    <li className="flex items-center gap-3 border-b border-[#EEF2F7] px-4 py-3 last:border-0">
      <Link to={to} className="min-w-0 flex-1"><span className="block truncate font-semibold text-strong">{name}</span><span className="block truncate text-xs">{line}</span></Link>
      <button type="button" onClick={onSkip} className="shrink-0 rounded-lg px-2 py-2 text-xs font-semibold text-ink hover:bg-surface" title="Remove from today's list without sending">Skip</button>
      {send}
    </li>
  )
}
