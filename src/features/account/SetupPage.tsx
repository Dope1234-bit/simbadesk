import { useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { firstLoginSetup } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { Button, Card, Field, Input, Notice } from '../../components/ui'
import { gymName } from '../../lib/gym'

const MIN = 10

/** Shown instead of the app until the person has chosen their own name, username and (if still needed) password. */
export function SetupPage() {
  const { profile, setup, signIn, signOut } = useAuth()
  const needPassword = Boolean(setup?.must_change)
  const [name, setName] = useState(profile && !/^(owner|admin|trainer|staff)$/i.test(profile.full_name) ? profile.full_name : '')
  const [username, setUsername] = useState(setup?.username && !/^(owner|admin|trainer|staff)$/.test(setup.username) ? setup.username : '')
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)

  const u = username.trim().toLowerCase()
  const userOk = /^[a-z0-9][a-z0-9._-]{2,31}$/.test(u)
  const pwProblem =
    next.length > 0 && next.length < MIN ? `Use at least ${MIN} characters.`
    : next.length > 0 && next === cur ? 'The new password must be different from the starter one.'
    : next.length > 0 && u.length >= 4 && next.toLowerCase().includes(u) ? 'The password must not contain your username.'
    : again.length > 0 && again !== next ? 'The two new passwords do not match.' : null
  const pwOk = needPassword ? next.length >= MIN && !pwProblem && again === next : (next === '' || (next.length >= MIN && !pwProblem && again === next))
  const ok = name.trim().length >= 2 && userOk && cur.length > 0 && pwOk

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!ok) return
    setBusy(true); setErr(null)
    try {
      await firstLoginSetup({ full_name: name.trim(), username: u, current_password: cur, ...(next ? { new_password: next } : {}) })
      const bad = await signIn(u, next || cur) // fresh session under the new username
      if (bad) { await signOut(); setErr('Saved. Please sign in with your new username and password.') }
    } catch (x) {
      setErr(describeError(x))
    } finally { setBusy(false) }
  }

  const type = show ? 'text' : 'password'
  return (
    <div className="mx-auto w-full max-w-lg p-4 sm:p-6">
      <h1 className="mb-1 text-2xl font-extrabold text-strong">Set up your login</h1>
      <p className="mb-4 text-sm">Welcome to {gymName()}. Choose your own name, username and password. The starter password you were given stops working once you do.</p>
      <Card>
        <form className="flex flex-col gap-3" onSubmit={submit} autoComplete="off">
          <Field label="Your name" hint="Shown next to everything you record.">{(id) => <Input id={id} autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Your username" hint="3 to 32 small letters, numbers or dots, like tendai or tendai.moyo." error={username && !userOk ? 'Use 3 to 32 small letters, numbers, dots, dashes or underscores.' : undefined}>
            {(id) => <Input id={id} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value)} />}
          </Field>
          <Field label={needPassword ? 'Starter password' : 'Current password'} hint="The one you signed in with just now.">{(id) => <Input id={id} type={type} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />}</Field>
          <Field label={needPassword ? 'New password' : 'New password (optional)'} hint={needPassword ? `At least ${MIN} characters. A few random words works well.` : `Leave empty to keep your password, or choose a new one (at least ${MIN} characters).`}>
            {(id) => <Input id={id} type={type} autoComplete="new-password" maxLength={72} value={next} onChange={(e) => setNext(e.target.value)} />}
          </Field>
          {(needPassword || next) && <Field label="New password again">{(id) => <Input id={id} type={type} autoComplete="new-password" maxLength={72} value={again} onChange={(e) => setAgain(e.target.value)} />}</Field>}
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={show} onChange={(e) => setShow(e.target.checked)} />Show passwords</label>
          {pwProblem && <p role="alert" className="text-sm text-bad">{pwProblem}</p>}
          {err && <Notice tone={err.startsWith('Saved') ? 'ok' : 'warn'}>{err}</Notice>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={!ok}>Save and continue</Button>
            <Button type="button" variant="secondary" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
