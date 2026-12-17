import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { LogoMark } from '../../components/brand'
import { Icon } from '../../components/icons'
import { receiptMessage, WaButton } from '../../components/member'
import { Badge, Button, ErrorBox, Loading, ReasonDialog, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { getPayment, voidPayment } from '../../lib/api'
import { dateOnly, dateTime, localToday, money } from '../../lib/format'
import { PRODUCT, useGym } from '../../lib/gym'
import { METHOD_LABEL } from '../../lib/types'

/** A receipt the desk can show, print or send on WhatsApp. Voiding keeps the record and shows why. */
export function ReceiptPage() {
  const { id = '' } = useParams()
  const gym = useGym()
  const { profile } = useAuth()
  const toast = useToast()
  const pay = useAsync(() => getPayment(id), [id])
  const [voiding, setVoiding] = useState(false)
  if (pay.loading && !pay.data) return <Loading />
  if (pay.error) return <ErrorBox error={pay.error} onRetry={pay.reload} />
  const p = pay.data
  if (!p) return <p className="p-6 text-center">Receipt not found.</p>
  const voided = p.status === 'voided'
  // owners can void any payment; front desk only their own, on the same day (the database enforces it)
  const canVoid = !voided && (profile?.role === 'owner' || (profile?.role === 'admin' && p.recorded_by === profile.id && p.paid_on === localToday()))
  const name = p.members?.full_name ?? 'Member'

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-3 flex items-center justify-between gap-2 print:hidden">
        <Link to={`/members/${p.member_id}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand"><Icon name="arrowLeft" className="h-4 w-4" />{name}</Link>
        <Button variant="secondary" onClick={() => window.print()}><Icon name="printer" className="h-4 w-4" />Print</Button>
      </div>
      <article className="print-area relative overflow-hidden rounded-[22px] border border-[#EAF0F7] bg-white p-6 shadow-sm print:border-0 print:shadow-none">
        {voided && <span className="pointer-events-none absolute right-[-40px] top-8 rotate-45 bg-bad px-12 py-1 text-xs font-extrabold uppercase tracking-widest text-white">Void</span>}
        <header className="flex items-center gap-3 border-b border-dashed border-[#DCE4EF] pb-4">
          <LogoMark className="h-12 w-12" />
          <span className="min-w-0"><span className="block text-lg font-extrabold text-strong">{gym?.name}</span><span className="block text-xs">{[gym?.address, gym?.city].filter(Boolean).join(', ')}{gym?.phone ? ` · ${gym.phone}` : ''}</span></span>
        </header>
        <div className="py-4 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#6B7A90]">Receipt {p.receipt_no}</p>
          <p className={`mt-1 text-4xl font-black tracking-tight ${voided ? 'text-[#8A97AA] line-through' : 'text-strong'}`}>{money(p.amount)}</p>
          <p className="mt-1 text-sm">{METHOD_LABEL[p.method]}{p.reference ? ` · Ref ${p.reference}` : ''}</p>
        </div>
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 border-t border-dashed border-[#DCE4EF] pt-4 text-sm">
          <dt className="text-[#6B7A90]">Member</dt><dd className="text-right font-semibold text-strong">{name}{p.members?.member_no ? ` (#${p.members.member_no})` : ''}</dd>
          <dt className="text-[#6B7A90]">Plan</dt><dd className="text-right font-semibold text-strong">{p.plan_name}</dd>
          <dt className="text-[#6B7A90]">Valid</dt><dd className="text-right font-semibold text-strong">{dateOnly(p.starts_on)} – {dateOnly(p.ends_on)}</dd>
          <dt className="text-[#6B7A90]">Paid on</dt><dd className="text-right font-semibold text-strong">{dateOnly(p.paid_on)}</dd>
          <dt className="text-[#6B7A90]">Recorded</dt><dd className="text-right text-strong">{dateTime(p.created_at)}</dd>
          {p.note && <><dt className="text-[#6B7A90]">Note</dt><dd className="text-right text-strong">{p.note}</dd></>}
        </dl>
        {voided && <p className="mt-4 rounded-xl bg-bad-bg p-3 text-sm text-bad"><b>Voided</b>{p.voided_at ? ` ${dateTime(p.voided_at)}` : ''}: {p.void_reason}</p>}
        <p className="mt-5 text-center text-[11px] text-[#8A97AA]">Thank you for training with us · {PRODUCT.name}</p>
      </article>
      <div className="mt-4 flex flex-col gap-2 print:hidden">
        {!voided && p.members?.phone && <WaButton phone={p.members.phone} kind="receipt" memberId={p.member_id} text={receiptMessage(p, name)}>Send receipt on WhatsApp</WaButton>}
        {voided ? <Badge tone="bad">This payment was voided and is not counted</Badge> : canVoid && <Button variant="danger" onClick={() => setVoiding(true)}>Void this payment</Button>}
      </div>
      {voiding && <ReasonDialog title="Void payment" label="Why? (e.g. typed the wrong amount)" confirmLabel="Void payment" danger onClose={() => setVoiding(false)}
        onConfirm={async (reason) => { await voidPayment(p.id, reason); setVoiding(false); toast.ok('Payment voided'); pay.reload() }} />}
    </div>
  )
}
