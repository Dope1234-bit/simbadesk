import { useMemo, useState } from 'react'
import { Icon } from '../../components/icons'
import { Stat } from '../../components/member'
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageTitle, ReasonDialog, Select, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { addExpense, listExpenses, paymentTotals, voidExpense } from '../../lib/api'
import { dateShort, localToday, money, newKey, startOfMonth } from '../../lib/format'
import { EXPENSE_LABEL, type Expense, type ExpenseCategory } from '../../lib/types'
import { PeriodPicker, periodRange, type Period } from '../payments/PaymentsPage'

/** Money going out: rent, salaries, repairs. With payments in, this is what the gym actually made. */
export function ExpensesPage() {
  const today = localToday()
  const toast = useToast()
  const [period, setPeriod] = useState<Period>('month')
  const [custom, setCustom] = useState({ from: startOfMonth(today), to: today })
  const { from, to } = periodRange(period, today, custom)
  const list = useAsync(() => listExpenses(from, to), [from, to])
  const income = useAsync(() => paymentTotals(from, to), [from, to])
  const [adding, setAdding] = useState(false)
  const [voiding, setVoiding] = useState<Expense | null>(null)
  const live = (list.data ?? []).filter((e) => e.status === 'recorded')
  const spent = live.reduce((s, e) => s + Number(e.amount), 0)
  const byCat = useMemo(() => {
    const m: Partial<Record<ExpenseCategory, number>> = {}
    for (const e of live) m[e.category] = (m[e.category] ?? 0) + Number(e.amount)
    return Object.entries(m).sort((a, b) => b[1] - a[1]) as [ExpenseCategory, number][]
  }, [live])

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Expenses" subtitle="Rent, salaries, repairs and everything else going out." action={<Button onClick={() => setAdding(true)}><Icon name="plus" className="h-4 w-4" />Add expense</Button>} />
      <PeriodPicker period={period} onPeriod={setPeriod} custom={custom} onCustom={setCustom} />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="In" value={income.data ? money(income.data.total) : '…'} tone="ok" />
        <Stat label="Out" value={list.data ? money(spent) : '…'} tone="warn" />
        <Stat label="Left" value={income.data && list.data ? money(income.data.total - spent) : '…'} tone="brand" />
      </div>
      {byCat.length > 0 && (
        <Card className="mb-4">
          <h2 className="mb-2 font-bold text-strong">Where it went</h2>
          <ul className="flex flex-col gap-2">
            {byCat.map(([c, v]) => (
              <li key={c} className="text-sm">
                <span className="flex justify-between"><span className="font-semibold text-strong">{EXPENSE_LABEL[c]}</span><span className="font-bold text-strong">{money(v)}</span></span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface"><span className="block h-full rounded-full bg-pop" style={{ width: `${Math.max(3, (v / spent) * 100)}%` }} /></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : !list.data?.length ? <Empty title="No expenses in this period" /> : (
        <Card className="!p-0">
          <ul className="divide-y divide-[#EEF2F7]">
            {list.data.map((e) => (
              <li key={e.id} className={`flex min-h-16 items-center gap-3 px-4 py-2 ${e.status === 'voided' ? 'opacity-60' : ''}`}>
                <span className="w-14 shrink-0 text-xs font-bold text-strong">{dateShort(e.spent_on)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-strong">{e.description}</span><span className="block truncate text-xs">{EXPENSE_LABEL[e.category]}{e.status === 'voided' ? ` · voided: ${e.void_reason}` : ''}</span></span>
                <span className={`shrink-0 font-extrabold ${e.status === 'voided' ? 'text-[#8A97AA] line-through' : 'text-strong'}`}>{money(e.amount)}</span>
                {e.status === 'recorded' ? <button type="button" onClick={() => setVoiding(e)} className="shrink-0 rounded-lg px-2 py-2 text-xs font-semibold text-bad hover:bg-bad-bg">Void</button> : <Badge tone="neutral">Void</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {adding && <AddExpenseDialog onClose={() => setAdding(false)} onSaved={() => { setAdding(false); list.reload(); toast.ok('Expense saved') }} />}
      {voiding && <ReasonDialog title="Void expense" label="Why?" confirmLabel="Void expense" danger onClose={() => setVoiding(null)}
        onConfirm={async (reason) => { await voidExpense(voiding.id, reason); setVoiding(null); list.reload(); toast.ok('Expense voided') }} />}
    </div>
  )
}

function AddExpenseDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ category: 'rent' as ExpenseCategory, description: '', amount: '', spent_on: localToday() })
  const key = useMemo(() => newKey(), [])
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const ok = f.description.trim().length >= 2 && Number(f.amount) > 0
  return (
    <Modal title="Add expense" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!ok) return; setBusy(true); setErr(null)
        try { await addExpense({ ...f, description: f.description.trim(), key }); onSaved() } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <Field label="Type">{(id) => <Select id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCategory })}>{(Object.keys(EXPENSE_LABEL) as ExpenseCategory[]).map((c) => <option key={c} value={c}>{EXPENSE_LABEL[c]}</option>)}</Select>}</Field>
        <Field label="What for">{(id) => <Input id={id} autoFocus maxLength={160} placeholder="December rent" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Amount">{(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />}</Field>
          <Field label="Date">{(id) => <Input id={id} type="date" max={localToday()} value={f.spent_on} onChange={(e) => setF({ ...f, spent_on: e.target.value })} />}</Field>
        </div>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} disabled={!ok}>Save</Button></div>
      </form>
    </Modal>
  )
}
