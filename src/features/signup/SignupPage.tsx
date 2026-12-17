import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Icon } from '../../components/icons'
import { Spinner, useDebounced } from '../../components/ui'
import { gymCodeAvailable, signupGym } from '../../lib/api'
import { cleanCode, PRODUCT, saveGymCode } from '../../lib/gym'
import { LogoMark } from '../../components/brand'
import { PALETTES, themeStyle } from '../../lib/theme'
import { Preview } from './ColourPicker'
import { Big } from '../../components/BigInput'

const ERR: Record<string, string> = {
  code_taken: 'That gym code is already taken. Try another.',
  invalid_code: 'The gym code can use small letters, numbers and dashes (3 to 40).',
  invalid_gym_name: 'Enter the name of your gym.',
  invalid_name: 'Enter your full name.',
  invalid_username: 'Username: 3 to 32 small letters or numbers (not "admin" or "staff").',
  weak_password: 'Choose a stronger password: at least 10 characters, not your username.',
  invalid_phone: 'Type the gym’s WhatsApp number, e.g. 077 123 4567.',
  too_many: 'Too many sign-ups from this network. Try again in an hour.',
  create_failed: 'Something went wrong. Please try again.',
}
const RESERVED = ['owner', 'admin', 'trainer', 'administrator', 'root', 'support', 'staff', 'simbadesk', 'system', 'user', 'test', 'demo', 'manager', 'accounts', 'member']
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/
/** Zimbabwe mobile (07x xxx xxxx / +263 7x xxx xxxx) or an international number with its country code */
const zwMobile = (p: string) => { const d = p.replace(/\D/g, ''); return /^(263|0)7[1-8][0-9]{7}$/.test(d) || (p.trim().startsWith('+') && /^[1-9][0-9]{9,14}$/.test(d)) }

/** "Iron Lion Gym & Fitness" -> "iron-lion" */
const suggestCode = (name: string) => cleanCode(name.toLowerCase().replace(/&/g, ' ').replace(/\b(gym|fitness|club|health|centre|center|studio|the|and|of)\b/g, ' ').trim().replace(/\s+/g, '-')).replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-').slice(0, 40)
/** "Tendai Moyo" -> "tendai" */
const suggestUser = (name: string) => (name.trim().split(/\s+/)[0] ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32)

type Step = 'name' | 'code' | 'where' | 'colours' | 'role' | 'you' | 'username' | 'password' | 'check'
const STEPS: Step[] = ['name', 'code', 'where', 'colours', 'role', 'you', 'username', 'password', 'check']
const at = (x: Step) => STEPS.indexOf(x)

/** Sign-up, one question at a time. The page takes on the gym's colours as soon as they are picked. */
export function SignupPage() {
  const { signIn } = useAuth()
  const [f, setF] = useState({ gym_name: '', code: '', owner_name: '', phone: '', city: '', username: '', password: '', website: '' })
  const [pal, setPal] = useState(PALETTES[0])
  const [role, setRole] = useState<'owner' | 'admin' | null>(null)
  const [codeTouched, setCodeTouched] = useState(false)
  const [userTouched, setUserTouched] = useState(false)
  const [codeOk, setCodeOk] = useState<boolean | null>(null)
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ code: string; username: string } | null>(null)
  const [showPw, setShowPw] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  const code = cleanCode(codeTouched ? f.code : suggestCode(f.gym_name))
  const username = (userTouched ? f.username : suggestUser(f.owner_name)).trim().toLowerCase()
  const debounced = useDebounced(code, 350)
  useEffect(() => {
    let alive = true
    if (debounced.length < 3) { setCodeOk(null); return }
    setCodeOk(null)
    gymCodeAvailable(debounced).then((v) => { if (alive) setCodeOk(v) }).catch(() => { if (alive) setCodeOk(null) })
    return () => { alive = false }
  }, [debounced])
  useEffect(() => { const t = setTimeout(() => field.current?.focus(), 260); return () => clearTimeout(t) }, [step])

  const s = STEPS[step]
  const pwStrength = f.password.length < 10 ? 0 : f.password.length < 14 || !/[0-9]/.test(f.password) ? 1 : 2
  const problem: Record<Step, string | null> = {
    name: f.gym_name.trim().length < 2 ? 'Type your gym’s name.' : null,
    code: code.length < 3 ? 'At least 3 letters or numbers.' : codeOk === false ? ERR.code_taken : codeOk !== true ? 'Checking…' : null,
    where: zwMobile(f.phone) ? null : 'Type the gym’s WhatsApp number, e.g. 077 123 4567.',
    colours: null,
    role: role ? null : 'Choose one.',
    you: f.owner_name.trim().length < 2 ? 'Type your full name.' : null,
    username: !USERNAME_RE.test(username) || RESERVED.includes(username) ? 'Use 3 to 32 small letters or numbers, not a word like “admin”.' : null,
    password: f.password.length < 10 ? 'At least 10 characters.' : f.password.toLowerCase().includes(username) ? 'Don’t put your username in your password.' : null,
    check: null,
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  const go = (n: number) => { setError(null); setDir(n > step ? 1 : -1); setStep(n) }
  const next = () => { if (!problem[s]) go(Math.min(step + 1, STEPS.length - 1)) }

  const create = async () => {
    setBusy(true); setError(null)
    const r = await signupGym({ ...f, code, username, role: role ?? 'owner', brand_color: pal.primary, brand_color_2: pal.secondary })
    if ('error' in r) {
      setError(ERR[r.error] ?? ERR.create_failed); setBusy(false)
      if (r.error === 'code_taken' || r.error === 'invalid_code') go(at('code'))
      else if (r.error === 'invalid_username') go(at('username'))
      else if (r.error === 'weak_password') go(at('password'))
      else if (r.error === 'invalid_phone') go(at('where'))
      return
    }
    saveGymCode(r.code)
    setDone({ code: r.code, username: r.username })
    const err = await signIn(r.username, f.password, r.code)
    if (err) { setError(`Your gym is ready. Sign in with code "${r.code}" and username "${r.username}".`); setBusy(false) }
  }

  if (done && !error) {
    return (
      <Shell pal={pal}>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-pop text-on-pop"><Icon name="check" className="h-8 w-8" /></span>
          <h1 className="mt-5 text-[28px] font-extrabold leading-tight text-strong">{f.gym_name} is ready</h1>
          <p className="mt-2">Opening your gym…</p>
          <div className="mt-6 w-full rounded-2xl bg-brand-soft p-4 text-left text-sm">
            <p>Gym code: <strong className="font-mono text-brand">{done.code}</strong></p>
            <p className="mt-1">Your username: <strong className="font-mono text-brand">{done.username}</strong></p>
            <p className="mt-2 text-xs">Write these down. Your staff use the gym code to sign in.</p>
          </div>
          <Spinner />
        </div>
      </Shell>
    )
  }

  return (
    <Shell pal={pal} step={step} onBack={step > 0 ? () => go(step - 1) : undefined}>
      <form className="flex flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (s === 'check') void create(); else next() }}>
        <div key={step} className={dir === 1 ? 'su-in-right' : 'su-in-left'}>
          {s === 'name' && <Q title="What’s your gym called?" sub="The full name, as on your signboard.">
            <Big ref={field} label="Gym name" placeholder="e.g. Iron Lion Gym" maxLength={120} value={f.gym_name} onChange={set('gym_name')} />
          </Q>}

          {s === 'code' && <Q title="Pick a short gym code" sub="Your staff type this once when they sign in, and it’s in your join link. Small letters, numbers and dashes.">
            <Big ref={field} label="Gym code" autoCapitalize="none" spellCheck={false} placeholder="your-gym" value={code}
              onChange={(e) => { setCodeTouched(true); setF((v) => ({ ...v, code: e.target.value })) }} aria-invalid={codeOk === false} />
            <p className={`mt-3 flex items-center gap-2 text-sm font-semibold ${codeOk ? 'text-ok' : codeOk === false ? 'text-bad' : 'text-ink'}`}>
              {codeOk ? <><Icon name="check" className="h-4 w-4" />Available</> : codeOk === false ? 'Taken: try another' : code.length >= 3 ? 'Checking…' : ' '}
            </p>
          </Q>}

          {s === 'where' && <Q title="The gym’s WhatsApp number" sub="Members and new leads reach you on it, and we use it to help you get set up or back in if you forget your password.">
            <div className="flex flex-col gap-4">
              <Big ref={field} label="Gym WhatsApp number" type="tel" inputMode="tel" autoComplete="tel" placeholder="077 123 4567" maxLength={30} value={f.phone} onChange={set('phone')} />
              <Big label="Town or city (optional)" placeholder="Bindura" maxLength={60} value={f.city} onChange={set('city')} />
            </div>
          </Q>}

          {s === 'colours' && <Q title="Pick your gym colours" sub="The whole app and your join page take these colours. You can change them any time.">
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Gym colours">
              {PALETTES.map((p) => (
                <button key={p.name} type="button" role="radio" aria-checked={p === pal} aria-label={p.name} onClick={() => setPal(p)}
                  className={`flex h-12 overflow-hidden rounded-xl ring-offset-2 transition-transform active:scale-95 ${p === pal ? 'ring-[3px] ring-strong' : 'ring-1 ring-[#E3E9F2]'}`}>
                  <span className="flex-[3]" style={{ background: p.primary }} /><span className="flex-[2]" style={{ background: p.secondary }} />
                </button>
              ))}
            </div>
            <p className="mt-2 text-center text-sm font-semibold text-strong">{pal.name}</p>
            <Preview primary={pal.primary} secondary={pal.secondary} name={f.gym_name} className="mt-3" />
          </Q>}

          {s === 'role' && <Q title="What is your job at the gym?" sub="Either of you can set the gym up and pay for SimbaDesk. You can add the other one later.">
            <div className="flex flex-col gap-3" role="radiogroup" aria-label="Your job">
              {([['owner', 'I’m the owner', 'I own the gym. I see everything: money, staff, reports.', 'dashboard'], ['admin', 'I run the front desk', 'I manage members, payments and check-ins. I can add the owner later.', 'receipt']] as const).map(([v, t, d, ic]) => (
                <button key={v} type="button" role="radio" aria-checked={role === v} onClick={() => { setRole(v); setTimeout(() => go(at('you')), 180) }}
                  className={`flex items-center gap-4 rounded-2xl border-2 p-4 text-left transition-colors ${role === v ? 'border-brand bg-brand-soft' : 'border-[#E3E9F2] bg-white hover:bg-surface'}`}>
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${role === v ? 'bg-brand text-white' : 'bg-surface text-brand'}`}><Icon name={ic} className="h-6 w-6" /></span>
                  <span><span className="block text-lg font-extrabold text-strong">{t}</span><span className="block text-sm">{d}</span></span>
                </button>
              ))}
            </div>
          </Q>}

          {s === 'you' && <Q title="And your name?" sub={role === 'admin' ? 'You run the front desk. You can add the owner from the Staff page.' : 'You are the owner. You’ll see everything: money, staff and reports.'}>
            <Big ref={field} label="Your full name" placeholder="e.g. Tendai Moyo" maxLength={80} autoComplete="name" value={f.owner_name} onChange={set('owner_name')} />
          </Q>}

          {s === 'username' && <Q title="Choose your username" sub={`You’ll sign in with this and the code “${code}”.`}>
            <Big ref={field} label="Username" autoCapitalize="none" spellCheck={false} autoComplete="username" placeholder="tendai" value={username}
              onChange={(e) => { setUserTouched(true); setF((v) => ({ ...v, username: e.target.value })) }} />
          </Q>}

          {s === 'password' && <Q title="Create a password" sub="At least 10 characters. A short sentence is easy to remember and hard to guess.">
            <div className="relative">
              <Big ref={field} label="Password" type={showPw ? 'text' : 'password'} autoComplete="new-password" value={f.password} onChange={set('password')} className="pr-14" />
              <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute bottom-0 right-0 flex h-16 w-14 items-center justify-center text-ink"><Icon name={showPw ? 'eyeOff' : 'eye'} /></button>
            </div>
            <div className="mt-3 flex gap-1.5" aria-hidden="true">
              {[0, 1, 2].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${f.password && i <= pwStrength ? ['bg-bad', 'bg-pop', 'bg-ok'][pwStrength] : 'bg-[#E3E9F2]'}`} />)}
            </div>
            <p className="mt-2 text-sm">{!f.password ? ' ' : ['Too short', 'Good', 'Strong'][pwStrength]}</p>
          </Q>}

          {s === 'check' && <Q title="All good?" sub="Check your details, then create your gym. 14 days free, no card.">
            <ul className="divide-y divide-[#EEF2F7] overflow-hidden rounded-2xl border border-[#E3E9F2] bg-white">
              {([['Gym', f.gym_name, at('name')], ['Gym code', code, at('code')], ['WhatsApp', [f.phone, f.city].filter(Boolean).join(' · '), at('where')], ['Colours', pal.name, at('colours')], ['You are', role === 'admin' ? 'Front desk' : 'Owner', at('role')], ['Your name', f.owner_name, at('you')], ['Username', username, at('username')]] as [string, string, number][]).map(([k, v, i]) => (
                <li key={k}><button type="button" onClick={() => go(i)} className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left hover:bg-surface">
                  <span className="text-sm">{k}</span><span className="flex min-w-0 items-center gap-2 font-semibold text-strong"><span className="truncate">{v}</span><span className="text-xs font-bold text-brand">Edit</span></span>
                </button></li>
              ))}
            </ul>
          </Q>}
        </div>

        {/* hidden from people; bots fill it in */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} className="absolute -left-[9999px] h-0 w-0 opacity-0" aria-hidden="true" />

        <div className="mt-auto pt-6">
          {error && <p role="alert" className="mb-3 rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{error}</p>}
          {problem[s] && s !== 'code' && (s === 'name' ? f.gym_name : s === 'you' ? f.owner_name : s === 'username' ? username : s === 'password' ? f.password : s === 'where' ? f.phone : '') !== '' &&
            <p className="mb-3 text-sm font-medium text-bad">{problem[s]}</p>}
          <button type="submit" disabled={!!problem[s] || busy}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-brand text-base font-extrabold text-white shadow-lg transition-all active:scale-[0.98] disabled:bg-[#C9D3E0] disabled:shadow-none">
            {busy ? <Spinner small /> : s === 'check' ? 'Create my gym' : 'Next'}
            {!busy && s !== 'check' && <Icon name="arrowRight" className="h-5 w-5" />}
          </button>
          {step === 0 && <p className="mt-4 text-center text-sm">Already using {PRODUCT.name}? <Link to="/login" className="font-bold text-brand">Sign in</Link></p>}
        </div>
      </form>
    </Shell>
  )
}

/** The frame: back arrow, progress bar, one question in the middle, the button at the bottom. */
function Shell({ pal, step, onBack, children }: { pal: { primary: string; secondary: string }; step?: number; onBack?: () => void; children: ReactNode }) {
  const pct = step === undefined ? 100 : Math.round(((step + 1) / STEPS.length) * 100)
  return (
    <div style={themeStyle(pal.primary, pal.secondary)} className="flex min-h-full flex-col bg-white text-ink">
      <header className="pt-safe sticky top-0 z-10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-5 pb-3">
          {onBack
            ? <button type="button" onClick={onBack} aria-label="Back" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-strong hover:bg-surface"><Icon name="arrowLeft" /></button>
            : <Link to="/welcome" aria-label={`${PRODUCT.name} home`} className="-ml-1 flex h-11 items-center gap-2 font-extrabold text-strong"><LogoMark className="h-8 w-8" rounded="rounded-lg" />{PRODUCT.name}</Link>}
          <span className="ml-auto text-xs font-semibold text-ink">{step === undefined ? 'Done' : `${step + 1} of ${STEPS.length}`}</span>
        </div>
        <div className="h-1 w-full bg-[#EEF2F7]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Sign-up progress">
          <div className="h-1 bg-pop transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-8 pt-8">{children}</main>
    </div>
  )
}

function Q({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div>
      <h1 className="text-[27px] font-extrabold leading-[1.15] tracking-tight text-strong">{title}</h1>
      <p className="mt-2 text-[15px] leading-relaxed">{sub}</p>
      <div className="mt-7">{children}</div>
    </div>
  )
}

