import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { PRODUCT, useGym } from '../lib/gym'

const daysLeft = (iso: string | null | undefined) => (iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000) : 0)

/** Trial days left, or a payment warning. Shown to the owner and front-desk managers. */
export function PlanBanner() {
  const { profile } = useAuth()
  const g = useGym()
  if (!g || !profile) return null
  const manager = profile.role === 'owner' || profile.role === 'admin'
  const pay = manager ? <Link to="/billing" className="ml-1 font-bold underline">Pay with EcoCash</Link> : <span className="ml-1">Tell the owner.</span>
  if (g.status === 'trial') {
    if (!manager) return null
    const d = daysLeft(g.trial_ends_at)
    if (d > 5) return null
    return <p role="status" className="mb-4 rounded-xl bg-warn-bg p-3 text-sm font-medium text-warn">{d > 0 ? `Free trial: ${d} day${d === 1 ? '' : 's'} left.` : 'Your free trial has ended.'}{pay}</p>
  }
  if (g.status === 'past_due') return manager ? <p role="status" className="mb-4 rounded-xl bg-warn-bg p-3 text-sm font-medium text-warn">SimbaDesk payment is overdue. The app switches to read-only soon.{pay}</p> : null
  if (g.status === 'locked') return <p role="alert" className="mb-4 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">Read-only: the SimbaDesk subscription has not been paid. Nothing is deleted; pay to continue.{pay}</p>
  if (g.status === 'suspended') return <p role="alert" className="mb-4 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">This gym is suspended. Contact {PRODUCT.name} support on WhatsApp {PRODUCT.support.phone}.</p>
  return null
}

/** On the owner's home: the plan at a glance and the way to pay, always one tap away. */
export function PlanCard() {
  const g = useGym()
  if (!g) return null
  const d = daysLeft(g.trial_ends_at)
  const paidLeft = daysLeft(g.paid_until)
  const [label, line, urgent] =
    g.status === 'trial' ? ['Free trial', d > 0 ? `${d} day${d === 1 ? '' : 's'} left` : 'Trial ended', d <= 5]
    : g.status === 'active' ? ['Paid', `${g.plan[0].toUpperCase()}${g.plan.slice(1)} plan · ${paidLeft > 0 ? `${paidLeft} days left` : 'renew now'}`, paidLeft <= 5]
    : g.status === 'past_due' ? ['Payment due', 'Pay now to keep working', true]
    : g.status === 'locked' ? ['Read-only', 'Pay to unlock everything', true]
    : ['Suspended', `Contact ${PRODUCT.name} support`, true]
  return (
    <Link to="/billing" className={`flex items-center gap-3 rounded-2xl border p-3.5 transition-shadow hover:shadow-md ${urgent ? 'border-pop bg-pop-soft' : 'border-[#E3E9F2] bg-white'}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-extrabold text-white">$</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-strong">{PRODUCT.name}: {label}</span>
        <span className="block truncate text-xs">{line}</span>
      </span>
      <span className="shrink-0 rounded-xl bg-brand px-3 py-2 text-xs font-bold text-white">{g.status === 'active' ? 'Billing' : 'Pay'}</span>
    </Link>
  )
}
