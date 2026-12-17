import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Stat } from '../../components/member'
import { Badge, Button, Card, Empty, ErrorBox, Input, Loading, PageTitle, Pagination, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { listPayments, PAGE_SIZE, paymentTotals } from '../../lib/api'
import { dateOnly, dateShort, localToday, money, shiftDate, startOfMonth, startOfWeek } from '../../lib/format'
import { gymName } from '../../lib/gym'
import { METHOD_LABEL, type PayMethod, type Payment } from '../../lib/types'
import { supabase } from '../../lib/supabase'

export type Period = 'today' | 'week' | 'month' | 'last_month' | 'custom'
export function periodRange(p: Period, today: string, custom: { from: string; to: string }): { from: string; to: string } {
  if (p === 'today') return { from: today, to: today }
  if (p === 'week') return { from: startOfWeek(today), to: today }
  if (p === 'month') return { from: startOfMonth(today), to: today }
  if (p === 'last_month') { const end = shiftDate(startOfMonth(today), -1); return { from: startOfMonth(end), to: end } }
  return custom
}
export const PERIODS: [Period, string][] = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['last_month', 'Last month'], ['custom', 'Pick dates']]

export function PeriodPicker({ period, onPeriod, custom, onCustom }: { period: Period; onPeriod: (p: Period) => void; custom: { from: string; to: string }; onCustom: (c: { from: string; to: string }) => void }) {
  return (
    <div className="mb-4 flex flex-col gap-2">
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {PERIODS.map(([p, l]) => <button key={p} type="button" onClick={() => onPeriod(p)} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${period === p ? 'bg-brand text-white' : 'border border-[#DCE4EF] bg-white text-strong'}`}>{l}</button>)}
      </div>
      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold">From<Input type="date" value={custom.from} max={custom.to} onChange={(e) => onCustom({ ...custom, from: e.target.value })} /></label>
          <label className="text-xs font-semibold">To<Input type="date" value={custom.to} min={custom.from} onChange={(e) => onCustom({ ...custom, to: e.target.value })} /></label>
        </div>
      )}
    </div>
  )
}

/** Every payment taken, by period, with totals per method (cash in the drawer vs EcoCash on the phone). */
export function PaymentsPage() {
  const today = localToday()
  const toast = useToast()
  const [period, setPeriod] = useState<Period>('month')
  const [custom, setCustom] = useState({ from: startOfMonth(today), to: today })
  const [page, setPage] = useState(0)
  const { from, to } = periodRange(period, today, custom)
  const totals = useAsync(() => paymentTotals(from, to), [from, to])
  const list = useAsync(() => listPayments(from, to, page), [from, to, page])
  const [exporting, setExporting] = useState(false)

  const exportCsv = async () => {
    setExporting(true)
    try {
      const { data, error } = await supabase.from('payments').select('receipt_no,paid_on,amount,method,reference,plan_name,starts_on,ends_on,status,void_reason,members(full_name,phone,member_no)')
        .gte('paid_on', from).lte('paid_on', to).order('paid_on').limit(5000)
      if (error) throw error
      const rows = (data ?? []) as unknown as (Payment & { members: { full_name: string; phone: string; member_no: number } | null })[]
      const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
      const head = ['Receipt', 'Paid on', 'Member no', 'Member', 'Phone', 'Plan', 'Starts', 'Ends', 'Amount', 'Method', 'Reference', 'Status', 'Void reason']
      const lines = rows.map((r) => [r.receipt_no, r.paid_on, r.members?.member_no, r.members?.full_name, r.members?.phone, r.plan_name, r.starts_on, r.ends_on, r.amount, METHOD_LABEL[r.method], r.reference, r.status, r.void_reason].map(esc).join(','))
      const blob = new Blob(['\uFEFF' + [head.join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${gymName().replace(/[^a-z0-9]+/gi, '-')}-payments-${from}-to-${to}.csv`; a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    } catch { toast.fail('Could not download. Try again.') } finally { setExporting(false) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Payments" subtitle={from === to ? dateOnly(from) : `${dateOnly(from)} to ${dateOnly(to)}`}
        action={<Button variant="secondary" loading={exporting} onClick={() => void exportCsv()}><Icon name="share" className="h-4 w-4" />Download (Excel)</Button>} />
      <PeriodPicker period={period} onPeriod={(p) => { setPeriod(p); setPage(0) }} custom={custom} onCustom={(c) => { setCustom(c); setPage(0) }} />
      {totals.error ? <ErrorBox error={totals.error} onRetry={totals.reload} /> : (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat tone="brand" label="Total taken" value={totals.data ? money(totals.data.total) : '…'} hint={totals.data ? `${totals.data.count} payment${totals.data.count === 1 ? '' : 's'}` : undefined} />
          {totals.data && Object.entries(totals.data.byMethod).sort((a, b) => b[1] - a[1]).map(([m, v]) => <Stat key={m} label={METHOD_LABEL[m as PayMethod] ?? m} value={money(v)} />)}
        </div>
      )}
      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : !list.data?.rows.length ? (
        <Empty title="No payments in this period" hint="Payments are taken on a member's page or when adding a member." />
      ) : (
        <Card className="!p-0">
          <ul className="divide-y divide-[#EEF2F7]">
            {list.data.rows.map((p) => (
              <li key={p.id}><Link to={`/receipts/${p.id}`} className={`flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-surface ${p.status === 'voided' ? 'opacity-60' : ''}`}>
                <span className="w-14 shrink-0 text-xs font-bold text-strong">{dateShort(p.paid_on)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-strong">{p.members?.full_name ?? 'Member'}</span><span className="block truncate text-xs">{p.plan_name} · {METHOD_LABEL[p.method]} · {p.receipt_no}</span></span>
                <span className="shrink-0 text-right"><span className={`block font-extrabold ${p.status === 'voided' ? 'text-[#8A97AA] line-through' : 'text-strong'}`}>{money(p.amount)}</span>{p.status === 'voided' && <Badge tone="bad">Voided</Badge>}</span>
              </Link></li>
            ))}
          </ul>
          <div className="px-4 pb-3"><Pagination page={page} total={list.data.total} size={PAGE_SIZE} onPage={setPage} /></div>
        </Card>
      )}
    </div>
  )
}
