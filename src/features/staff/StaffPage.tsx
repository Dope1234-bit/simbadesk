import { useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/brand'
import { Icon } from '../../components/icons'
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, Modal, Notice, PageTitle, useAsync } from '../../components/ui'
import { useToast } from '../../components/toast'
import { createStaff, gymLimits, listStaff, resetStaff, setStaffActive, type IssuedLogin } from '../../lib/api'
import { describeError } from '../../lib/errors'
import { useGym } from '../../lib/gym'
import { ROLE_NAME, type AppRole, type Profile } from '../../lib/types'

const ROLE_HINT: Record<AppRole, string> = {
  trainer: 'Checks members in, adds members, sends WhatsApp follow-ups. Never sees money.',
  admin: 'Runs the front desk: payments, receipts, plans, expenses and reports.',
  owner: 'Sees and controls everything, including staff and the SimbaDesk plan.',
}

/** Logins for the people who work at the gym. Each person signs in with the gym code, their username and their own password. */
export function StaffPage() {
  const { profile } = useAuth()
  const gym = useGym()
  const toast = useToast()
  const isOwner = profile?.role === 'owner'
  const staff = useAsync(listStaff, [])
  const limits = useAsync(gymLimits, [])
  const [adding, setAdding] = useState(false)
  const [issued, setIssued] = useState<(IssuedLogin & { title: string }) | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const people = staff.data ?? []
  const activeCount = people.filter((p) => p.active).length
  const full = limits.data?.max_staff != null && activeCount >= limits.data.max_staff

  const toggle = async (p: Profile) => {
    if (p.active && !window.confirm(`Switch off ${p.full_name}'s access? They can no longer sign in. Their records stay.`)) return
    setBusy(p.id)
    try { await setStaffActive(p.id, !p.active); toast.ok(p.active ? `${p.full_name} can no longer sign in` : `${p.full_name} can sign in again`); staff.reload() } catch (e) { toast.fail(describeError(e)) } finally { setBusy(null) }
  }
  const reset = async (p: Profile) => {
    if (!window.confirm(`Give ${p.full_name} a new starter password? Their old password stops working.`)) return
    setBusy(p.id)
    try { setIssued({ ...(await resetStaff(p.id)), title: 'New starter password' }) } catch (e) { toast.fail(describeError(e)) } finally { setBusy(null) }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Staff" subtitle={`Everyone signs in with the gym code ${gym?.slug ?? ''}, their username and their own password.`}
        action={<Button disabled={full} onClick={() => setAdding(true)}><Icon name="userPlus" className="h-4 w-4" />Add staff</Button>} />
      {full && <div className="mb-3"><Notice tone="warn">Your plan allows {limits.data?.max_staff} staff logins. Switch someone off or upgrade in Plan & billing to add more.</Notice></div>}
      {staff.loading && !staff.data ? <Loading /> : staff.error ? <ErrorBox error={staff.error} onRetry={staff.reload} /> : (
        <ul className="flex flex-col gap-2">
          {people.map((p) => {
            const me = p.id === profile?.id
            const canManage = !me && (isOwner || p.role !== 'owner')
            return (
              <li key={p.id}><Card className={`flex flex-wrap items-center gap-3 ${p.active ? '' : 'opacity-60'}`}>
                <Avatar name={p.full_name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-strong">{p.full_name}{me && <span className="ml-1 text-xs font-semibold text-[#6B7A90]">(you)</span>}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs"><Badge tone={p.role === 'owner' ? 'info' : 'neutral'}>{ROLE_NAME[p.role]}</Badge>{!p.active && <Badge tone="bad">Switched off</Badge>}</span>
                </span>
                {canManage && (
                  <span className="flex gap-1.5">
                    {p.active && <Button variant="ghost" className="!min-h-10 !px-3 text-xs" loading={busy === p.id} onClick={() => void reset(p)}>New password</Button>}
                    <Button variant={p.active ? 'ghost' : 'secondary'} className={`!min-h-10 !px-3 text-xs ${p.active ? 'text-bad' : ''}`} loading={busy === p.id} disabled={!p.active && full} onClick={() => void toggle(p)}>{p.active ? 'Switch off' : 'Switch on'}</Button>
                  </span>
                )}
              </Card></li>
            )
          })}
        </ul>
      )}
      <div className="mt-5 grid gap-2 text-xs sm:grid-cols-3">
        {(['owner', 'admin', 'trainer'] as AppRole[]).map((r) => <p key={r} className="rounded-xl bg-white p-3"><b className="block text-strong">{ROLE_NAME[r]}</b>{ROLE_HINT[r]}</p>)}
      </div>
      {adding && <AddStaffDialog isOwner={isOwner} hasOwner={people.some((p) => p.role === 'owner' && p.active)} onClose={() => setAdding(false)}
        onDone={(i) => { setAdding(false); setIssued({ ...i, title: `${i.full_name} added` }); staff.reload(); limits.reload() }} />}
      {issued && <IssuedDialog issued={issued} onClose={() => setIssued(null)} />}
    </div>
  )
}

function AddStaffDialog({ isOwner, hasOwner, onClose, onDone }: { isOwner: boolean; hasOwner: boolean; onClose: () => void; onDone: (i: IssuedLogin) => void }) {
  const [name, setName] = useState(''); const [username, setUsername] = useState('')
  const [role, setRole] = useState<AppRole>('trainer')
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null)
  const u = username.trim().toLowerCase()
  const valid = name.trim().length >= 2 && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(u)
  const roles = (['trainer', 'admin', 'owner'] as AppRole[]).filter((r) => r !== 'owner' || isOwner || !hasOwner)
  return (
    <Modal title="Add staff" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!valid) return; setBusy(true); setErr(null)
        try { onDone(await createStaff({ full_name: name.trim(), username: u, role })) } catch (x) { setErr(x) } finally { setBusy(false) }
      }}>
        <div role="radiogroup" aria-label="Their job" className={`grid gap-2 ${roles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {roles.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => setRole(r)}
              className={`min-h-12 rounded-xl border-2 px-2 text-sm font-bold ${role === r ? 'border-brand bg-brand-soft text-brand' : 'border-[#DCE4EF] text-strong'}`}>{r === 'admin' ? 'Front desk' : ROLE_NAME[r]}</button>
          ))}
        </div>
        <p className="text-xs">{ROLE_HINT[role]}</p>
        <Field label="Full name">{(id) => <Input id={id} autoFocus maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Username" hint="Letters, numbers, dots or dashes. They sign in with this.">{(id) => <Input id={id} maxLength={32} autoCapitalize="none" autoComplete="off" placeholder="tatenda" value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} />}</Field>
        {err !== null && <ErrorBox error={err} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy} disabled={!valid}>Create login</Button></div>
      </form>
    </Modal>
  )
}

/** The starter password is shown once. The person picks their own password the first time they sign in. */
function IssuedDialog({ issued, onClose }: { issued: IssuedLogin & { title: string }; onClose: () => void }) {
  const gym = useGym()
  const toast = useToast()
  const text = `${gym?.name ?? 'Gym'} staff login\nOpen: ${window.location.origin}\nGym code: ${gym?.slug ?? ''}\nUsername: ${issued.username}\nStarter password: ${issued.password}\nYou will choose your own password when you first sign in.`
  return (
    <Modal title={issued.title} onClose={onClose}>
      <Notice tone="ok">Give these details to {issued.full_name}. The password is shown only once.</Notice>
      <dl className="my-3 grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 rounded-xl bg-surface p-4 text-sm">
        <dt className="text-xs uppercase">Gym code</dt><dd className="font-mono font-bold text-strong">{gym?.slug}</dd>
        <dt className="text-xs uppercase">Username</dt><dd className="font-mono font-bold text-strong">{issued.username}</dd>
        <dt className="text-xs uppercase">Password</dt><dd className="select-all font-mono text-base font-bold text-strong">{issued.password}</dd>
      </dl>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(text).then(() => toast.ok('Copied'), () => toast.fail('Could not copy')) }}><Icon name="copy" className="h-4 w-4" />Copy</Button>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white"><Icon name="whatsapp" className="h-4 w-4" />Send</a>
        <Button onClick={onClose}>Done</Button>
      </div>
    </Modal>
  )
}
