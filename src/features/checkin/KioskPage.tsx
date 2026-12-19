import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setKioskMode, useAuth } from '../../auth/AuthProvider'
import { Icon } from '../../components/icons'
import { LogoMark } from '../../components/brand'
import { Button, Field, Input, Modal, Spinner } from '../../components/ui'
import { checkIn, checkinSync, kioskFind, kioskRoster, type RosterEntry, type SyncItem } from '../../lib/api'
import { cacheGet, cacheSet, isNetworkError, outbox } from '../../lib/outbox'
import { supabase } from '../../lib/supabase'
import { dateOnly, localToday, newKey } from '../../lib/format'
import { useGym } from '../../lib/gym'
import type { CheckinResult } from '../../lib/types'

type Match = { id: string; name: string; member_no: number; paid: boolean; expires_on: string | null }
type View = { kind: 'type' } | { kind: 'pick'; list: Match[] } | { kind: 'done'; r: CheckinResult; name: string } | { kind: 'none' } | { kind: 'error' }

/** A tablet at the door: members type their phone number and check themselves in. Unpaid members are sent to the desk. */
export function KioskPage() {
  const gym = useGym()
  const nav = useNavigate()
  const { session } = useAuth()
  const [digits, setDigits] = useState('')
  const [view, setView] = useState<View>({ kind: 'type' })
  const [busy, setBusy] = useState(false)
  const [exit, setExit] = useState(false)

  useEffect(() => { setKioskMode(true); return () => setKioskMode(false) }, [])
  const rosterKey = `sd.kiosk.roster.${gym?.id ?? ''}`
  const queueKey = `sd.kiosk.outbox.${gym?.id ?? ''}`
  const [offline, setOffline] = useState(!navigator.onLine)
  const [pending, setPending] = useState(() => outbox.list<SyncItem>(queueKey).length)

  // keep a copy of the member list on this tablet, and send check-ins made while the network was down
  useEffect(() => {
    if (!gym) return
    let stop = false
    const refresh = async () => {
      try { const r = await kioskRoster(); if (!stop) { cacheSet(rosterKey, r); setOffline(false) } } catch (e) { if (isNetworkError(e)) setOffline(true) }
      const items = outbox.list<SyncItem>(queueKey)
      if (items.length) {
        try { const res = await checkinSync(items.slice(0, 200)); outbox.remove<SyncItem>(queueKey, res.map((x) => x.client_id)) } catch { /* try again later */ }
      }
      if (!stop) setPending(outbox.list<SyncItem>(queueKey).length)
    }
    void refresh()
    const t = window.setInterval(() => void refresh(), 5 * 60 * 1000)
    const on = () => { setOffline(false); void refresh() }
    const off = () => setOffline(true)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { stop = true; window.clearInterval(t); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [gym, rosterKey, queueKey])

  // every result clears itself so the next person can start
  useEffect(() => {
    if (view.kind === 'type' || view.kind === 'pick') return
    const t = window.setTimeout(() => { setView({ kind: 'type' }); setDigits('') }, view.kind === 'done' && view.r.status === 'ok' ? 3500 : 6000)
    return () => window.clearTimeout(t)
  }, [view])

  /** No network: check against the saved member list and keep the check-in to send later. Unpaid members still go to the desk. */
  const finishOffline = (m: Match) => {
    setOffline(true)
    const paid = !!m.expires_on && m.expires_on >= localToday()
    const base = { member: m.name, member_no: m.member_no, expires_on: m.expires_on, paid } as const
    if (!paid) { setView({ kind: 'done', r: { ...base, status: m.expires_on ? 'expired' : 'no_membership' }, name: m.name }); return }
    const lastKey = `sd.kiosk.last.${m.id}`
    const last = cacheGet<string>(lastKey)
    if (last && Date.now() - new Date(last).getTime() < 2 * 3600 * 1000) { setView({ kind: 'done', r: { ...base, status: 'already', at: last }, name: m.name }); return }
    const at = new Date().toISOString()
    outbox.add<SyncItem>(queueKey, { member_id: m.id, at, client_id: newKey() }); cacheSet(lastKey, at)
    setPending(outbox.list<SyncItem>(queueKey).length)
    const days = Math.round((new Date(`${m.expires_on}T00:00:00`).getTime() - new Date(`${localToday()}T00:00:00`).getTime()) / 86400000)
    setView({ kind: 'done', r: { ...base, status: 'ok', days_left: days }, name: m.name })
  }
  const offlineMatches = (): Match[] => {
    const key = digits.replace(/\D/g, '').slice(-9)
    return (cacheGet<RosterEntry[]>(rosterKey) ?? []).filter((r) => r.k === key).map((r) => ({ id: r.id, name: r.name, member_no: r.no, paid: !!r.exp && r.exp >= localToday(), expires_on: r.exp }))
  }

  const finish = async (m: Match) => {
    setBusy(true)
    try { const r = await checkIn(m.id, false, 'kiosk'); setView({ kind: 'done', r, name: m.name }) }
    catch (e) { if (isNetworkError(e)) finishOffline(m); else setView({ kind: 'error' }) }
    finally { setBusy(false) }
  }
  const submit = async () => {
    if (digits.length < 9) return
    setBusy(true)
    try {
      const list = await kioskFind(digits)
      if (!list.length) setView({ kind: 'none' })
      else if (list.length === 1) await finish(list[0])
      else setView({ kind: 'pick', list })
    } catch (e) {
      if (!isNetworkError(e)) setView({ kind: 'error' })
      else {
        const list = offlineMatches()
        if (!list.length) setView({ kind: 'none' })
        else if (list.length === 1) finishOffline(list[0])
        else setView({ kind: 'pick', list })
      }
    } finally { setBusy(false) }
  }
  const press = (k: string) => setDigits((d) => (k === 'del' ? d.slice(0, -1) : d.length >= 13 ? d : d + k))
  const shown = digits.replace(/^(\d{4})(\d{0,3})(\d{0,6}).*/, (_m, a: string, b: string, c: string) => [a, b, c].filter(Boolean).join(' '))

  return (
    <div className="flex min-h-full flex-col bg-brand text-white">
      <header className="pt-safe flex items-center justify-between gap-3 px-5 pb-3">
        <span className="flex items-center gap-3"><LogoMark className="h-11 w-11 !bg-white/10" /><span className="text-lg font-extrabold">{gym?.name}</span></span>
        <span className="flex items-center gap-2">{(offline || pending > 0) && <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{offline ? 'Offline: still working' : 'Sending…'}{pending ? ` · ${pending} to send` : ''}</span>}<button type="button" onClick={() => setExit(true)} className="rounded-xl px-3 py-2 text-xs font-bold text-brand-muted hover:bg-white/10">Staff: exit</button></span>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-10">
        {view.kind === 'type' && (
          <>
            <h1 className="text-center text-3xl font-extrabold">Check in</h1>
            <p className="mt-2 text-center text-brand-muted">Type your phone number</p>
            <p className="mt-6 min-h-14 rounded-2xl bg-white/10 px-4 py-3 text-center font-mono text-3xl font-bold tracking-wider" aria-live="polite">{shown || <span className="text-white/40">07__ ___ ___</span>}</p>
            <div className="mt-5 grid grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map((k) => (
                <button key={k} type="button" disabled={busy || (k === 'ok' && digits.length < 9)} onClick={() => (k === 'ok' ? void submit() : press(k))}
                  className={`flex h-[72px] items-center justify-center rounded-2xl text-3xl font-extrabold transition-transform active:scale-95 disabled:opacity-40 ${k === 'ok' ? 'bg-pop text-on-pop' : 'bg-white/10 hover:bg-white/15'}`}>
                  {k === 'del' ? <Icon name="arrowLeft" className="h-7 w-7" /> : k === 'ok' ? (busy ? <Spinner small /> : <Icon name="check" className="h-8 w-8" />) : k}
                </button>
              ))}
            </div>
          </>
        )}
        {view.kind === 'pick' && (
          <>
            <h1 className="text-center text-2xl font-extrabold">Which one are you?</h1>
            <div className="mt-6 flex flex-col gap-3">
              {view.list.map((m) => <button key={m.id} type="button" disabled={busy} onClick={() => void finish(m)} className="min-h-16 rounded-2xl bg-white/10 px-5 text-left text-xl font-bold hover:bg-white/15">{m.name} <span className="text-sm text-brand-muted">#{m.member_no}</span></button>)}
              <button type="button" onClick={() => { setView({ kind: 'type' }); setDigits('') }} className="mt-2 text-sm font-semibold text-brand-muted underline">Start again</button>
            </div>
          </>
        )}
        {view.kind === 'done' && (view.r.status === 'ok' || view.r.status === 'already' ? (
          <div className="flex flex-col items-center text-center">
            <span className="flex h-24 w-24 items-center justify-center rounded-full bg-[#22C55E]"><Icon name="check" className="h-14 w-14" /></span>
            <h1 className="mt-6 text-3xl font-extrabold">{view.r.status === 'already' ? `You're already in, ${view.name.split(' ')[0]}` : `Welcome, ${view.name.split(' ')[0]}!`}</h1>
            {view.r.status === 'ok' && view.r.days_left !== null && view.r.days_left !== undefined && <p className="mt-2 text-lg text-brand-muted">{view.r.days_left <= 3 ? `Your membership ends ${view.r.days_left === 0 ? 'today' : `in ${view.r.days_left} days`}. Renew at the desk.` : 'Have a great session.'}</p>}
          </div>
        ) : (
          <div className="flex flex-col items-center text-center">
            <span className="flex h-24 w-24 items-center justify-center rounded-full bg-[#EF4444]"><Icon name="x" className="h-14 w-14" /></span>
            <h1 className="mt-6 text-3xl font-extrabold">Please see the front desk</h1>
            <p className="mt-2 text-lg text-brand-muted">{view.r.status === 'expired' ? `Your membership ended ${dateOnly(view.r.expires_on)}.` : 'There is no membership on your number yet.'}</p>
          </div>
        ))}
        {view.kind === 'none' && <Message title="Number not found" line="Check the number, or see the front desk to sign up." />}
        {view.kind === 'error' && <Message title="Something went wrong" line="Please see the front desk." />}
      </main>
      {exit && <ExitDialog email={session?.user.email ?? ''} onClose={() => setExit(false)} onExit={() => nav('/checkin')} />}
    </div>
  )
}

const Message = ({ title, line }: { title: string; line: string }) => (
  <div className="flex flex-col items-center text-center"><h1 className="text-3xl font-extrabold">{title}</h1><p className="mt-2 text-lg text-brand-muted">{line}</p></div>
)

/** Leaving the kiosk needs the staff password, so members cannot wander into the app. */
function ExitDialog({ email, onClose, onExit }: { email: string; onClose: () => void; onExit: () => void }) {
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  return (
    <Modal title="Exit kiosk" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('')
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
        setBusy(false)
        if (error) setErr('Wrong password.'); else onExit()
      }}>
        <Field label="Your password (staff)">{(id) => <Input id={id} type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>
        {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Stay</Button><Button type="submit" loading={busy} disabled={!pw}>Exit</Button></div>
      </form>
    </Modal>
  )
}
