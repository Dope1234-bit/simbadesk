import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { Button, Card, ErrorBox, Field, Input, Notice, PageTitle } from '../../components/ui'
import { ROLE_NAME } from '../../lib/types'
import { useGym } from '../../lib/gym'
import { APP_VERSION } from '../../lib/version'

const MIN = 10

export function AccountPage() {
  const { profile, session, setup } = useAuth()
  const gym = useGym()
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState(false)

  const problem =
    next.length > 0 && next.length < MIN ? `Use at least ${MIN} characters.`
    : next.length > 0 && next === cur ? 'The new password must be different from the current one.'
    : again.length > 0 && again !== next ? 'The two new passwords do not match.' : null
  const ok = cur.length > 0 && next.length >= MIN && next !== cur && again === next

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!ok || !session?.user.email) return
    setBusy(true); setErr(null); setDone(false)
    try {
      // re-check the current password first, so a borrowed unlocked phone cannot change it
      const chk = await supabase.auth.signInWithPassword({ email: session.user.email, password: cur })
      if (chk.error) { setErr('The current password is not correct.'); return }
      const up = await supabase.auth.updateUser({ password: next })
      if (up.error) { setErr(/weak|pwned|leak|compromis|known/i.test(up.error.message) ? 'That password is too easy to guess or has appeared in a data leak. Choose another.' : 'Could not change the password. Try again.'); return }
      setDone(true); setCur(''); setNext(''); setAgain('')
    } catch { setErr('Could not change the password. Check your connection and try again.') } finally { setBusy(false) }
  }

  return (
    <>
      <PageTitle title="My account" subtitle={profile ? `${profile.full_name} · ${ROLE_NAME[profile.role]}` : undefined} />
      <Card className="mb-4 max-w-lg">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs uppercase tracking-wide">Gym</dt><dd className="font-bold text-strong">{gym?.name ?? '—'}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide">Gym code</dt><dd className="font-bold text-strong">{gym?.slug ?? '—'}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide">Username</dt><dd className="font-bold text-strong">{setup?.username ?? session?.user.email ?? '—'}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide">App version</dt><dd className="font-bold text-strong">{APP_VERSION}</dd></div>
        </dl>
      </Card>
      <Card className="max-w-lg">
        <h2 className="mb-3 font-bold text-strong">Change my password</h2>
        <form className="flex flex-col gap-3" onSubmit={submit} autoComplete="off">
          <Field label="Current password">{(id) => <Input id={id} type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />}</Field>
          <Field label="New password" hint={`At least ${MIN} characters. A few random words works well.`} error={problem && next.length > 0 && problem.startsWith('Use') ? problem : undefined}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
          </Field>
          <Field label="New password again" error={problem && again.length > 0 && problem.startsWith('The two') ? problem : undefined}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />}
          </Field>
          {problem && problem.startsWith('The new') && <p role="alert" className="text-sm text-bad">{problem}</p>}
          {err && <ErrorBox error={new Error(err)} />}
          {done && <Notice tone="ok">Password changed. Use the new one next time you sign in.</Notice>}
          <div><Button type="submit" loading={busy} disabled={!ok}>Change password</Button></div>
        </form>
      </Card>
      <p className="mt-4 max-w-lg text-sm">Never share your password. Everything you record is saved in the activity log under your name.</p>
    </>
  )
}
