import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Icon } from '../components/icons'
import { LogoMark } from '../components/brand'
import { Big } from '../components/BigInput'
import { Spinner } from '../components/ui'
import { cleanCode, getGym, PRODUCT, savedGymCode, saveGymCode } from '../lib/gym'
import { gymBrand, type GymBrand } from '../lib/api'
import { applyTheme } from '../lib/theme'

/** Sign-in: gym code (remembered on this phone), username, password. The page turns into the gym's colours as soon as the code is known. */
export function LoginPage() {
  const { signIn } = useAuth()
  const remembered = savedGymCode()
  const [code, setCode] = useState(remembered)
  const [editCode, setEditCode] = useState(!remembered)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const locked = attempts >= 5
  const [brand, setBrand] = useState<GymBrand | null>(null)
  const [looking, setLooking] = useState(false)
  const [emailMode, setEmailMode] = useState(false)   // the SimbaDesk team signs in with an email, no gym
  const userRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const c = cleanCode(code)
    if (c.length < 3) { setBrand(null); setLooking(false); if (!getGym()) applyTheme(); return }
    setLooking(true)
    const t = setTimeout(() => { void gymBrand(c).then((b) => { setBrand(b); setLooking(false); if (!getGym()) applyTheme(b?.brand_color, b?.brand_color_2) }) }, 350)
    return () => clearTimeout(t)
  }, [code])
  useEffect(() => { if (!editCode) userRef.current?.focus() }, [editCode])

  const c = cleanCode(code)
  const known = !!brand && !editCode

  return (
    <div className="flex min-h-full flex-col bg-white text-ink">
      <header className="pt-safe sticky top-0 z-10 border-b border-[#EEF2F7] bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5 pb-3">
          <Link to="/welcome" aria-label={`${PRODUCT.name} home`} className="-ml-1 flex h-11 items-center gap-2 font-extrabold text-strong"><LogoMark className="h-8 w-8" rounded="rounded-lg" />{PRODUCT.name}</Link>
          <Link to="/signup" className="rounded-xl px-3 py-2 text-sm font-bold text-brand hover:bg-brand-soft">Register a gym</Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-8 pt-8">
        {known && (
          <div className="su-in-right flex items-center gap-3 rounded-2xl bg-brand p-4 text-white">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-pop text-on-pop"><Icon name="dumbbell" className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-lg font-extrabold leading-tight">{brand.name}</span>
              <span className="block truncate text-sm text-brand-muted">{brand.tagline ?? `Gym code: ${c}`}</span>
            </span>
            <button type="button" onClick={() => { setEditCode(true); setPassword('') }} className="min-h-10 shrink-0 rounded-lg bg-white/10 px-3 text-xs font-bold hover:bg-white/20">Change</button>
          </div>
        )}

        <h1 className="mt-7 text-[27px] font-extrabold leading-[1.15] tracking-tight text-strong">{known ? 'Welcome back' : emailMode ? 'SimbaDesk team sign-in' : 'Sign in to your gym'}</h1>
        <p className="mt-2 text-[15px]">{known ? 'Enter your username and password.' : emailMode ? 'Use your SimbaDesk team email.' : 'Start with your gym code. The gym owner gave it to you.'}</p>

        <form className="mt-7 flex flex-1 flex-col" onSubmit={async (e) => {
          e.preventDefault()
          if (locked) return
          if (!emailMode && c.length < 3) { setError('Enter your gym code.'); return }
          setBusy(true); setError(null)
          const err = await signIn(username, password, c)
          if (!err && !emailMode) saveGymCode(c)
          if (err) { setError(err); setAttempts((a) => a + 1); setTimeout(() => setAttempts(0), 60_000) }
          setBusy(false)
        }}>
          <div className="flex flex-col gap-4">
            {!known && !emailMode && (
              <div>
                <Big label="Gym code" autoFocus={editCode} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="organization" placeholder="your-gym"
                  value={code} onChange={(e) => { setCode(e.target.value); setError(null) }} />
                <p className={`mt-2 flex min-h-5 items-center gap-2 text-sm font-semibold ${brand ? 'text-ok' : 'text-ink'}`}>
                  {c.length < 3 ? '' : looking ? 'Looking for your gym…' : brand ? <><Icon name="check" className="h-4 w-4" />{brand.name}</> : <span className="text-bad">No gym with that code</span>}
                </p>
              </div>
            )}
            {(known || brand || emailMode) && (
              <>
                <Big ref={userRef} label={emailMode ? 'Email' : 'Username'} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" placeholder={emailMode ? 'you@example.com' : 'Your username'} required value={username} onChange={(e) => setUsername(e.target.value)} />
                <div className="relative">
                  <Big label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" required className="pr-14" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute bottom-0 right-0 flex h-16 w-14 items-center justify-center text-ink"><Icon name={show ? 'eyeOff' : 'eye'} /></button>
                </div>
              </>
            )}
          </div>

          <div className="mt-auto pt-8">
            {error && <p role="alert" className="mb-3 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{error}</p>}
            {locked && <p className="mb-3 rounded-xl bg-warn-bg p-3 text-sm font-medium text-warn">Too many tries. Wait a minute and try again.</p>}
            <button type="submit" disabled={busy || locked || (!brand && !emailMode) || !username || !password}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-brand text-base font-extrabold text-white shadow-lg transition-all active:scale-[0.98] disabled:bg-[#C9D3E0] disabled:shadow-none">
              {busy ? <Spinner small /> : <>Sign in<Icon name="arrowRight" className="h-5 w-5" /></>}
            </button>
            {!known && <button type="button" onClick={() => { setEmailMode((v) => !v); setError(null) }} className="mt-3 w-full text-center text-xs font-semibold text-ink underline-offset-2 hover:underline">{emailMode ? 'Sign in with a gym code' : 'SimbaDesk team? Sign in with email'}</button>}
            <p className="mt-4 text-center text-sm">New gym? <Link to="/signup" className="font-bold text-brand">Start free for 14 days</Link></p>
            <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-[#7A889C]"><Icon name="shield" className="h-3.5 w-3.5 shrink-0" />Forgot your password? Ask the gym owner to reset it.</p>
          </div>
        </form>
      </main>
    </div>
  )
}
