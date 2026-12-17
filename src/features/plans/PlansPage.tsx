import { useState } from 'react'
import { Icon } from '../../components/icons'
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageTitle, Select, Textarea, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { listPlans, upsertPlan } from '../../lib/api'
import { durationLabel, money } from '../../lib/format'
import type { DurationUnit, Plan } from '../../lib/types'

const QUICK: { name: string; duration_value: number; duration_unit: DurationUnit; price: string }[] = [
  { name: 'Day pass', duration_value: 1, duration_unit: 'day', price: '3' },
  { name: 'Weekly', duration_value: 1, duration_unit: 'week', price: '10' },
  { name: 'Monthly', duration_value: 1, duration_unit: 'month', price: '30' },
  { name: '3 months', duration_value: 3, duration_unit: 'month', price: '80' },
]

/** The memberships the gym sells. Price changes apply to new payments only; old receipts keep what was paid. */
export function PlansPage() {
  const plans = useAsync(listPlans, [])
  const toast = useToast()
  const [edit, setEdit] = useState<Partial<Plan> | null>(null)
  const toggle = async (p: Plan) => {
    try { await upsertPlan({ id: p.id, active: !p.active }); plans.reload(); toast.ok(p.active ? 'Plan hidden from new payments' : 'Plan is back on sale') } catch { toast.fail('Could not save. Try again.') }
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Membership plans" subtitle="What you sell and for how much. Front desk picks one when taking a payment."
        action={<Button onClick={() => setEdit({ duration_value: 1, duration_unit: 'month', active: true, public: true })}><Icon name="plus" className="h-4 w-4" />Add plan</Button>} />
      {plans.loading && !plans.data ? <Loading /> : plans.error ? <ErrorBox error={plans.error} onRetry={plans.reload} /> : !plans.data?.length ? (
        <Card>
          <Empty title="No plans yet" hint="Start with the usual ones. You can change the prices." />
          <div className="mt-2 grid grid-cols-2 gap-2">
            {QUICK.map((q) => <button key={q.name} type="button" onClick={() => setEdit({ ...q, active: true, public: true })} className="min-h-14 rounded-xl border-[1.5px] border-dashed border-[#C9D3E0] p-3 text-left hover:border-brand"><span className="block font-bold text-strong">{q.name}</span><span className="text-xs">{durationLabel(q.duration_value, q.duration_unit)}</span></button>)}
          </div>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {plans.data.map((p) => (
            <li key={p.id}><Card className={`flex items-center gap-3 ${p.active ? '' : 'opacity-60'}`}>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-bold text-strong">{p.name}{!p.active && <Badge tone="neutral">Hidden</Badge>}{p.active && !p.public && <Badge tone="info">Desk only</Badge>}</span>
                <span className="block text-sm">{durationLabel(p.duration_value, p.duration_unit)}{p.description ? ` · ${p.description}` : ''}</span>
              </span>
              <span className="shrink-0 text-lg font-extrabold text-strong">{money(p.price)}</span>
              <Button variant="ghost" className="!min-h-10 !px-2" aria-label={`Edit ${p.name}`} onClick={() => setEdit(p)}><Icon name="edit" className="h-4 w-4" /></Button>
              <Button variant="ghost" className="!min-h-10 !px-2 text-xs" onClick={() => void toggle(p)}>{p.active ? 'Hide' : 'Show'}</Button>
            </Card></li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs">Plans marked “on your join page” are listed with their prices on your public free-trial page. Hidden plans stay on old receipts but can’t be sold.</p>
      {edit && <PlanDialog plan={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); plans.reload(); toast.ok('Plan saved') }} />}
    </div>
  )
}

function PlanDialog({ plan, onClose, onSaved }: { plan: Partial<Plan>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: plan.name ?? '', duration_value: String(plan.duration_value ?? 1), duration_unit: (plan.duration_unit ?? 'month') as DurationUnit,
    price: plan.price !== undefined ? String(plan.price) : '', description: plan.description ?? '', public: plan.public ?? true, sort: String(plan.sort ?? 0),
  })
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const n = Number(f.duration_value), price = Number(f.price)
  const ok = f.name.trim().length >= 2 && Number.isInteger(n) && n >= 1 && n <= 366 && f.price.trim() !== '' && price >= 0 && price < 100000
  return (
    <Modal title={plan.id ? 'Edit plan' : 'New plan'} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!ok) return; setBusy(true); setErr(null)
        try {
          await upsertPlan({ id: plan.id, name: f.name.trim(), duration_value: n, duration_unit: f.duration_unit, price: f.price.trim(), description: f.description.trim() || null, public: f.public, active: plan.active ?? true, sort: Number(f.sort) || 0 })
          onSaved()
        } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <Field label="Name">{(id) => <Input id={id} autoFocus maxLength={60} placeholder="Monthly" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Lasts">{(id) => <Input id={id} type="number" inputMode="numeric" min={1} max={366} value={f.duration_value} onChange={(e) => setF({ ...f, duration_value: e.target.value })} />}</Field>
          <Field label="Unit">{(id) => <Select id={id} value={f.duration_unit} onChange={(e) => setF({ ...f, duration_unit: e.target.value as DurationUnit })}><option value="day">Day(s)</option><option value="week">Week(s)</option><option value="month">Month(s)</option><option value="year">Year(s)</option></Select>}</Field>
        </div>
        <Field label="Price">{(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="0.01" placeholder="30" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />}</Field>
        <Field label="Short description (optional)" hint="e.g. “Gym floor + classes” or “Students with ID”">{(id) => <Textarea id={id} maxLength={160} className="!min-h-16" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold text-strong">Show on your join page<input type="checkbox" className="h-6 w-6" checked={f.public} onChange={(e) => setF({ ...f, public: e.target.checked })} /></label>
        <Field label="Order in lists" hint="Lower numbers come first">{(id) => <Input id={id} type="number" inputMode="numeric" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} />}</Field>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} disabled={!ok}>Save plan</Button></div>
      </form>
    </Modal>
  )
}
