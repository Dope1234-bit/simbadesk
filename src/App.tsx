import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { Loading, Notice, Button } from './components/ui'
import { isConfigured } from './lib/supabase'
import type { AppRole } from './lib/types'
import { LoginPage } from './features/LoginPage'
import { SetupPage } from './features/account/SetupPage'
import { HomePage } from './features/home/HomePage'
import { MembersPage } from './features/members/MembersPage'
import { AddMemberPage } from './features/members/AddMemberPage'
import { MemberPage } from './features/members/MemberPage'
import { CheckInPage } from './features/checkin/CheckInPage'
import { FollowUpsPage } from './features/followups/FollowUpsPage'

// pages people open less often load on demand, so the first screen arrives faster on mobile data
const LandingPage = lazy(() => import('./features/landing/LandingPage').then((m) => ({ default: m.LandingPage })))
const SignupPage = lazy(() => import('./features/signup/SignupPage').then((m) => ({ default: m.SignupPage })))
const MemberAppPage = lazy(() => import('./features/memberapp/MemberAppPage').then((m) => ({ default: m.MemberAppPage })))
const JoinPage = lazy(() => import('./features/join/JoinPage').then((m) => ({ default: m.JoinPage })))
const PlatformSetupPage = lazy(() => import('./features/platform/PlatformSetupPage').then((m) => ({ default: m.PlatformSetupPage })))
const PlatformPage = lazy(() => import('./features/platform/PlatformPage').then((m) => ({ default: m.PlatformPage })))
const AccountPage = lazy(() => import('./features/account/AccountPage').then((m) => ({ default: m.AccountPage })))
const GymSetupPage = lazy(() => import('./features/signup/GymSetupPage').then((m) => ({ default: m.GymSetupPage })))
const KioskPage = lazy(() => import('./features/checkin/KioskPage').then((m) => ({ default: m.KioskPage })))
const LeadsPage = lazy(() => import('./features/leads/LeadsPage').then((m) => ({ default: m.LeadsPage })))
const PlansPage = lazy(() => import('./features/plans/PlansPage').then((m) => ({ default: m.PlansPage })))
const PaymentsPage = lazy(() => import('./features/payments/PaymentsPage').then((m) => ({ default: m.PaymentsPage })))
const ReceiptPage = lazy(() => import('./features/payments/ReceiptPage').then((m) => ({ default: m.ReceiptPage })))
const ExpensesPage = lazy(() => import('./features/expenses/ExpensesPage').then((m) => ({ default: m.ExpensesPage })))
const ReportsPage = lazy(() => import('./features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const StaffPage = lazy(() => import('./features/staff/StaffPage').then((m) => ({ default: m.StaffPage })))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const BillingPage = lazy(() => import('./features/billing/BillingPage').then((m) => ({ default: m.BillingPage })))
const ActivityPage = lazy(() => import('./features/activity/ActivityPage').then((m) => ({ default: m.ActivityPage })))
const HelpPage = lazy(() => import('./features/help/HelpPage').then((m) => ({ default: m.HelpPage })))

const MANAGERS: AppRole[] = ['owner', 'admin']

/** Route guard for the screens only. The real protection is row security and the database functions. */
function Guard({ roles, children }: { roles: AppRole[]; children: React.ReactNode }) {
  const { profile } = useAuth()
  if (!profile) return null
  return roles.includes(profile.role) ? <>{children}</> : <Navigate to="/" replace />
}

export function App() {
  return <Suspense fallback={<Loading />}><AppRoutes /></Suspense>
}

function AppRoutes() {
  const { loading, session, profile, profileError, mustChange, isPlatformAdmin, signOut } = useAuth()
  const loc = useLocation()
  if (!isConfigured) return <div className="mx-auto max-w-lg p-6"><Notice tone="warn">The app is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</Notice></div>
  // a gym's public join page works for everyone, signed in or not
  if (loc.pathname.startsWith('/join/')) return <Routes><Route path="/join/:code" element={<JoinPage />} /></Routes>
  // the members' own app: no staff sign-in, works offline once opened
  if (loc.pathname === '/me') return <MemberAppPage />
  if (loading) return <Loading />
  // a phone that has signed in before skips the landing page and goes to sign-in
  let returning = false
  try {
    if (session) localStorage.setItem('sd_returning', '1')
    returning = localStorage.getItem('sd_returning') === '1'
  } catch { /* storage blocked: show the landing page */ }
  if (!session) {
    return (
      <Routes>
        <Route path="/" element={returning ? <Navigate to="/login" replace /> : <LandingPage />} />
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/platform-setup" element={<PlatformSetupPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    )
  }
  if (!profile && isPlatformAdmin) return <PlatformPage standalone />
  if (!profile) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4 p-6">
        <Notice tone="warn">{profileError ? 'Could not load your account. Check your connection and try again.' : 'Your login is switched off or has no gym yet. Ask the gym owner.'}</Notice>
        <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
      </div>
    )
  }
  if (mustChange) return <SetupPage />
  return (
    <Routes>
      <Route path="/kiosk" element={<KioskPage />} />
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="/checkin" element={<CheckInPage />} />
        <Route path="/members" element={<MembersPage />} />
        <Route path="/members/new" element={<AddMemberPage />} />
        <Route path="/members/:id" element={<MemberPage />} />
        <Route path="/followups" element={<FollowUpsPage />} />
        <Route path="/leads" element={<LeadsPage />} />
        <Route path="/plans" element={<Guard roles={MANAGERS}><PlansPage /></Guard>} />
        <Route path="/payments" element={<Guard roles={MANAGERS}><PaymentsPage /></Guard>} />
        <Route path="/receipts/:id" element={<Guard roles={MANAGERS}><ReceiptPage /></Guard>} />
        <Route path="/expenses" element={<Guard roles={MANAGERS}><ExpensesPage /></Guard>} />
        <Route path="/reports" element={<Guard roles={MANAGERS}><ReportsPage /></Guard>} />
        <Route path="/staff" element={<Guard roles={MANAGERS}><StaffPage /></Guard>} />
        <Route path="/settings" element={<Guard roles={MANAGERS}><SettingsPage /></Guard>} />
        <Route path="/setup" element={<Guard roles={MANAGERS}><GymSetupPage /></Guard>} />
        <Route path="/billing" element={<Guard roles={MANAGERS}><BillingPage /></Guard>} />
        <Route path="/activity" element={<Guard roles={MANAGERS}><ActivityPage /></Guard>} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/account" element={<AccountPage />} />
        {isPlatformAdmin && <Route path="/platform" element={<PlatformPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
