import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, PageTitle, Pagination, useAsync } from '../../components/ui'
import { listAudit, PAGE_SIZE } from '../../lib/api'
import { dateTime, money } from '../../lib/format'
import { ROLE_NAME, type AppRole, type AuditEvent } from '../../lib/types'

const LABEL: Record<string, string> = {
  'member.add': 'added a member', 'member.update': 'edited a member', 'member.archive': 'archived a member', 'member.restore': 'restored a member',
  'payment.record': 'took a payment', 'payment.void': 'voided a payment', 'plan.add': 'added a plan', 'plan.update': 'changed a plan',
  'lead.add': 'added a lead', 'lead.update': 'updated a lead', 'lead.join_link': 'got a new lead from the join page',
  'expense.add': 'recorded an expense', 'expense.void': 'voided an expense', 'gym.signup': 'created the gym', 'gym.update_profile': 'changed gym details',
  'gym.update_templates': 'changed WhatsApp messages', 'staff.create_owner': 'added an owner', 'staff.create_admin': 'added front desk staff',
  'staff.create_trainer': 'added a trainer', 'staff.activate': 'switched staff access on', 'staff.deactivate': 'switched staff access off',
  'account.first_login_setup': 'finished first sign-in', 'account.password_reset': 'reset a staff password', 'account.password_reset_by_platform': 'had a password reset by SimbaDesk support',
  'billing.submitted': 'sent a SimbaDesk payment', 'billing.paid': 'SimbaDesk payment approved', 'billing.rejected': 'SimbaDesk payment not approved',
}

/** Who did what, newest first. Nobody can edit or delete this list, so money changes can always be traced. */
export function ActivityPage() {
  const [page, setPage] = useState(0)
  const log = useAsync(() => listAudit(page), [page])
  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Activity" subtitle="Everything staff did in the system. This list cannot be edited or deleted." />
      {log.loading && !log.data ? <Loading /> : log.error ? <ErrorBox error={log.error} onRetry={log.reload} /> : !log.data?.rows.length ? <Empty title="Nothing yet" /> : (
        <Card className="!p-0">
          <ul className="divide-y divide-[#EEF2F7]">{log.data.rows.map((e) => <Row key={e.id} e={e} />)}</ul>
          <div className="px-4 pb-3"><Pagination page={page} total={log.data.total} size={PAGE_SIZE} onPage={setPage} /></div>
        </Card>
      )}
    </div>
  )
}

function Row({ e }: { e: AuditEvent }) {
  const d = (e.after_data ?? e.before_data ?? {}) as Record<string, unknown>
  const who = e.actor_name ?? (e.actor_role === 'anon' ? 'Join page' : e.actor_role === 'system' || e.actor_role === 'service' ? 'System' : 'Someone')
  const detail = [d.full_name, d.name, d.plan_name, d.description, d.receipt_no, d.amount !== undefined && d.amount !== null ? money(d.amount as string) : null]
    .filter((x) => typeof x === 'string' && x.length > 0).slice(0, 3).join(' · ')
  const to = e.entity_type === 'member' && e.entity_id ? `/members/${e.entity_id}` : e.entity_type === 'payment' && e.entity_id ? `/receipts/${e.entity_id}` : null
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-strong"><b>{who}</b>{e.actor_role in ROLE_NAME ? <span className="text-xs text-[#6B7A90]"> ({ROLE_NAME[e.actor_role as AppRole]})</span> : null} {LABEL[e.action] ?? e.action.replace(/[._]/g, ' ')}</span>
        {detail && <span className="block truncate text-xs">{detail}</span>}
        {e.reason && <span className="block text-xs italic">Reason: {e.reason}</span>}
      </span>
      <span className="shrink-0 text-right text-[11px] text-[#6B7A90]">{dateTime(e.occurred_at)}</span>
    </>
  )
  return <li>{to ? <Link to={to} className="flex items-start gap-3 px-4 py-3 hover:bg-surface">{body}</Link> : <div className="flex items-start gap-3 px-4 py-3">{body}</div>}</li>
}
