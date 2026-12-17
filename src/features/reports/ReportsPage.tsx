import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Stat } from '../../components/member'
import { Card, ErrorBox, Loading, PageTitle, useAsync } from '../../components/ui'
import { gymReport, revenueMonths } from '../../lib/api'
import { dateOnly, localToday, money, startOfMonth } from '../../lib/format'
import { useGym } from '../../lib/gym'
import { EXPENSE_LABEL, METHOD_LABEL, SOURCE_LABEL, type MonthRow, type Report } from '../../lib/types'
import { PeriodPicker, periodRange, type Period } from '../payments/PaymentsPage'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** The owner's report: money in and out, members won and lost, when people train, where new members come from. */
export function ReportsPage() {
  const gym = useGym()
  const today = localToday()
  const [period, setPeriod] = useState<Period>('month')
  const [custom, setCustom] = useState({ from: startOfMonth(today), to: today })
  const { from, to } = periodRange(period, today, custom)
  const rep = useAsync(() => gymReport(from, to), [from, to])
  const months = useAsync(() => revenueMonths(6), [])
  const r = rep.data

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Reports" subtitle={from === to ? dateOnly(from) : `${dateOnly(from)} to ${dateOnly(to)}`}
        action={r ? <a href={`https://wa.me/?text=${encodeURIComponent(summary(r, gym?.name ?? ''))}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white"><Icon name="whatsapp" className="h-4 w-4" />Share summary</a> : undefined} />
      <PeriodPicker period={period} onPeriod={setPeriod} custom={custom} onCustom={setCustom} />
      {rep.loading && !r ? <Loading /> : rep.error ? <ErrorBox error={rep.error} onRetry={rep.reload} /> : r && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat tone="brand" label="Money in" value={money(r.revenue)} hint={`${r.payments} payment${r.payments === 1 ? '' : 's'}`} />
            <Stat label="Money out" value={money(r.expenses)} to="/expenses" />
            <Stat tone={r.revenue - r.expenses >= 0 ? 'ok' : 'bad'} label="Profit" value={money(r.revenue - r.expenses)} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="New members" value={r.new_members} />
            <Stat label="Paid (all)" value={r.renewals} hint="new + renewals" />
            <Stat label="Lapsed" value={r.lapsed} hint="ended, not renewed" tone={r.lapsed ? 'warn' : 'plain'} to="/followups" />
            <Stat label="Paid up now" value={r.active_now} tone="ok" />
          </div>

          <Section title="Visits" hint={`${r.checkins} check-ins by ${r.unique_visitors} member${r.unique_visitors === 1 ? '' : 's'}`}>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-[#6B7A90]">By day of the week</p>
            <Columns data={DOW.map((d, i) => ({ label: d, n: r.by_weekday.find((x) => x.dow === i + 1)?.n ?? 0 }))} />
            {r.by_hour.length > 0 && (
              <>
                <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-[0.08em] text-[#6B7A90]">Busiest hours</p>
                <Columns data={hours(r)} />
              </>
            )}
          </Section>

          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Paid by">{r.by_method.length ? <Rows rows={r.by_method.map((x) => ({ label: METHOD_LABEL[x.method] ?? x.method, value: x.amount, note: `${x.n}×` }))} money /> : <None />}</Section>
            <Section title="Plans sold">{r.by_plan.length ? <Rows rows={r.by_plan.map((x) => ({ label: x.plan, value: x.amount, note: `${x.n}×` }))} money /> : <None />}</Section>
            <Section title="Spent on">{r.by_category.length ? <Rows rows={r.by_category.map((x) => ({ label: EXPENSE_LABEL[x.category] ?? x.category, value: x.amount }))} money /> : <None />}</Section>
            <Section title="Leads" hint={r.leads_new ? `${r.leads_joined} of ${r.leads_new} joined (${Math.round((r.leads_joined / r.leads_new) * 100)}%)` : undefined}>
              {r.by_source.length ? <Rows rows={r.by_source.map((x) => ({ label: SOURCE_LABEL[x.source] ?? x.source, value: x.n }))} /> : <None />}
            </Section>
          </div>

          <Section title="Most regular members">
            {r.top_members.length ? (
              <ol className="divide-y divide-[#EEF2F7]">
                {r.top_members.map((m, i) => (
                  <li key={m.id}><Link to={`/members/${m.id}`} className="flex min-h-11 items-center gap-3 py-1.5">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${i < 3 ? 'bg-pop text-on-pop' : 'bg-surface text-strong'}`}>{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-strong">{m.name}</span>
                    <span className="text-sm font-bold text-strong">{m.visits} visits</span>
                  </Link></li>
                ))}
              </ol>
            ) : <None />}
          </Section>
        </div>
      )}

      <div className="mt-4">
        <Section title="Last 6 months">
          {months.loading && !months.data ? <Loading /> : months.error ? <ErrorBox error={months.error} onRetry={months.reload} /> : months.data && <MonthChart rows={months.data} />}
        </Section>
      </div>
    </div>
  )
}

function hours(r: Report) {
  const first = Math.min(...r.by_hour.map((x) => x.hour)), last = Math.max(...r.by_hour.map((x) => x.hour))
  const out: { label: string; n: number }[] = []
  for (let h = first; h <= last; h++) out.push({ label: `${h}`, n: r.by_hour.find((x) => x.hour === h)?.n ?? 0 })
  return out
}

function summary(r: Report, gym: string) {
  return [
    `*${gym}* report, ${r.from === r.to ? dateOnly(r.from) : `${dateOnly(r.from)} to ${dateOnly(r.to)}`}`,
    `Money in: ${money(r.revenue)} (${r.payments} payments)`,
    `Money out: ${money(r.expenses)}`,
    `Profit: ${money(r.revenue - r.expenses)}`,
    `New members: ${r.new_members} · Lapsed: ${r.lapsed} · Paid up now: ${r.active_now}`,
    `Check-ins: ${r.checkins} by ${r.unique_visitors} members`,
    r.leads_new ? `Leads: ${r.leads_new} new, ${r.leads_joined} joined` : '',
  ].filter(Boolean).join('\n')
}

const Section = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <Card><h2 className="font-bold text-strong">{title}</h2>{hint && <p className="text-xs">{hint}</p>}<div className="mt-3">{children}</div></Card>
)
const None = () => <p className="py-2 text-sm text-[#8A97AA]">Nothing in this period.</p>

function Rows({ rows, money: isMoney }: { rows: { label: string; value: number; note?: string }[]; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <span className="flex justify-between gap-2"><span className="truncate font-semibold text-strong">{r.label}</span><span className="shrink-0 font-bold text-strong">{isMoney ? money(r.value) : r.value}{r.note && <span className="ml-1 text-xs font-normal">{r.note}</span>}</span></span>
          <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}

function Columns({ data }: { data: { label: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((x) => x.n))
  const top = Math.max(...data.map((x) => x.n))
  return (
    <div className="flex h-32 items-end gap-1.5" role="img" aria-label={data.map((x) => `${x.label}: ${x.n}`).join(', ')}>
      {data.map((x) => (
        <div key={x.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-[10px] font-bold text-strong">{x.n || ''}</span>
          <div className={`w-full rounded-t-md ${x.n === top && top > 0 ? 'bg-pop' : 'bg-brand'}`} style={{ height: `${Math.max(3, (x.n / max) * 88)}px` }} />
          <span className="text-[10px]">{x.label}</span>
        </div>
      ))}
    </div>
  )
}

function MonthChart({ rows }: { rows: MonthRow[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.revenue, r.expenses]))
  return (
    <>
      <div className="flex h-40 items-end gap-3" role="img" aria-label={rows.map((r) => `${r.month}: in ${money(r.revenue)}, out ${money(r.expenses)}`).join('; ')}>
        {rows.map((r) => (
          <div key={r.month} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div className="flex h-32 w-full items-end justify-center gap-0.5">
              <div className="w-1/2 rounded-t-md bg-brand" style={{ height: `${Math.max(2, (r.revenue / max) * 128)}px` }} title={`In ${money(r.revenue)}`} />
              <div className="w-1/2 rounded-t-md bg-pop" style={{ height: `${Math.max(2, (r.expenses / max) * 128)}px` }} title={`Out ${money(r.expenses)}`} />
            </div>
            <span className="text-[11px]">{new Date(`${r.month.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' })}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-xs"><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-brand" />Money in</span><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-pop" />Money out</span></div>
      <table className="mt-3 w-full text-sm">
        <thead><tr className="text-left text-xs text-[#6B7A90]"><th className="py-1 font-semibold">Month</th><th className="py-1 text-right font-semibold">In</th><th className="py-1 text-right font-semibold">Out</th><th className="py-1 text-right font-semibold">New</th></tr></thead>
        <tbody>{rows.slice().reverse().map((r) => <tr key={r.month} className="border-t border-[#EEF2F7]"><td className="py-1.5 font-semibold text-strong">{new Date(`${r.month.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</td><td className="py-1.5 text-right text-strong">{money(r.revenue)}</td><td className="py-1.5 text-right">{money(r.expenses)}</td><td className="py-1.5 text-right">{r.new_members}</td></tr>)}</tbody>
      </table>
    </>
  )
}
