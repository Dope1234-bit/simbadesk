import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Big } from '../../components/BigInput'
import { Icon } from '../../components/icons'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { PRODUCT } from '../../lib/gym'

const ERR: Record<string, string> = {
  invalid_link: 'This link has been used or has run out. Ask for a new one.',
  weak_password: 'Choose a stronger password: at least 12 characters, not your email name.',
  account_exists: 'An account with this email already exists. Sign in instead.',
  create_failed: 'Something went wrong. Please try again.',
}
async function call(body: Record<string, unknown>): Promise<{ email?: string; ok?: boolean; error?: string }> {
  const { data, error } = await supabase.functions.invoke('platform-setup', { body })
  if (error) {
    let code = 'create_failed'
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) code = j.error } catch { /* keep */ }
    return { error: code }
  }
  return data as { email?: string; ok?: boolean }
}

/** One-time link: the SimbaDesk owner makes their own platform account and chooses the password themselves. */
export function PlatformSetupPage() {
  const { signIn } = useAuth()
  // the token sits after # so it never reaches a server log
  const token = new URLSearchParams(window.location.hash.slice(1)).get('t') ?? new URLSearchParams(window.location.search).get('t') ?? ''
  const [email, setEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void call({ token }).then((r) => (r.error ? setError(ERR[r.error] ?? ERR.create_failed) : setEmail(r.email ?? null))) }, [token])
  const ok = pw.length >= 12 && pw === pw2

  return (
    <div className="flex min-h-full flex-col bg-white text-ink">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-8 pt-12">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white"><Icon name="shield" className="h-6 w-6" /></span>
        <h1 className="mt-6 text-[27px] font-extrabold leading-[1.15] tracking-tight text-strong">Your {PRODUCT.name} admin account</h1>
        <p className="mt-2 text-[15px]">See every gym, approve EcoCash payments and manage plans. Choose your own password: nobody else ever sees it.</p>
        {!email && !error && <div className="mt-10 flex justify-center"><Spinner /></div>}
        {error && !email && <p role="alert" className="mt-8 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{error} <Link to="/login" className="font-bold underline">Sign in</Link></p>}
        {email && (
          <form className="mt-8 flex flex-1 flex-col" onSubmit={async (e) => {
            e.preventDefault(); if (!ok) return
            setBusy(true); setError(null)
            const r = await call({ token, password: pw })
            if (r.error) { setError(ERR[r.error] ?? ERR.create_failed); setBusy(false); return }
            window.history.replaceState(null, '', '/')
            const err = await signIn(email, pw)
            if (err) { setError('Your account is ready. Sign in with your email and password.'); setBusy(false) }
          }}>
            <div className="flex flex-col gap-4">
              <div><p className="mb-1.5 text-xs font-bold uppercase tracking-[0.1em] text-[#8A97AA]">Email</p><p className="text-lg font-semibold text-strong">{email}</p></div>
              <div className="relative">
                <Big label="New password" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="pr-14" />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute bottom-0 right-0 flex h-16 w-14 items-center justify-center text-ink"><Icon name={show ? 'eyeOff' : 'eye'} /></button>
              </div>
              <Big label="Type it again" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              <p className="text-sm">{pw && pw.length < 12 ? 'At least 12 characters.' : pw2 && pw !== pw2 ? 'The two passwords are different.' : ' '}</p>
            </div>
            <div className="mt-auto pt-8">
              {error && <p role="alert" className="mb-3 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{error}</p>}
              <button type="submit" disabled={!ok || busy} className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-brand text-base font-extrabold text-white shadow-lg disabled:bg-[#C9D3E0] disabled:shadow-none">
                {busy ? <Spinner small /> : 'Save my password'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  )
}
