import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../../components/icons'
import { Spinner } from '../../components/ui'
import { memberApp, memberAppCheckin, type MemberCard } from '../../lib/api'
import { dateOnly, timeOnly } from '../../lib/format'
import { PRODUCT, waLink } from '../../lib/gym'
import { cacheGet, cacheSet, isNetworkError, outbox, sha256Hex } from '../../lib/outbox'
import { themeStyle } from '../../lib/theme'
import type { CheckinResult } from '../../lib/types'

const TOKEN = 'sd.member.token'
const CARD = 'sd.member.card'
const QUEUE = 'sd.member.outbox'
const LAST = 'sd.member.last'
type Queued = { client_id: string; door: string; at: string }
type Result = { kind: 'ok' | 'queued' | 'already' | 'bad'; title: string; line: string }

const todayIn = (tz: string) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) } }
const uuid = () => crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))

/**
 * The members' side: a member opens their personal link once (the gym sends it on WhatsApp), adds it to the home screen,
 * and checks in by scanning the QR code at the door. With no network it still works: the check-in waits on the phone and is sent later.
 */
export function MemberAppPage() {
  const [token, setToken] = useState<string | null>(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get('t')
    if (t) { try { localStorage.setItem(TOKEN, t) } catch { /* ignore */ } return t }
    try { return localStorage.getItem(TOKEN) } catch { return null }
  })
  const [door] = useState(() => new URLSearchParams(window.location.search).get('door'))
  const [card, setCard] = useState<MemberCard | null>(() => cacheGet<MemberCard>(CARD))
  const [state, setState] = useState<'loading' | 'ready' | 'invalid' | 'offline-empty'>(card ? 'ready' : 'loading')
  const [offline, setOffline] = useState(!navigator.onLine)
  const [pending, setPending] = useState(() => outbox.list<Queued>(QUEUE).length)
  const [result, setResult] = useState<Result | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const autoDone = useRef(false)

  // installable as its own app that opens straight to the member card
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    if (link) link.href = '/member.webmanifest'
    if (window.location.hash || window.location.search) window.history.replaceState(null, '', '/me')
  }, [])

  const load = useCallback(async () => {
    if (!token) return
    try {
      const c = await memberApp(token)
      setCard(c); cacheSet(CARD, c); setState('ready'); setOffline(false)
    } catch (e) {
      if (isNetworkError(e)) { setOffline(true); setState(cacheGet<MemberCard>(CARD) ? 'ready' : 'offline-empty') }
      else { try { localStorage.removeItem(TOKEN); localStorage.removeItem(CARD) } catch { /* ignore */ } setToken(null); setState('invalid') }
    }
  }, [token])

  // send check-ins that were made without network
  const flush = useCallback(async () => {
    if (!token) return
    const items = outbox.list<Queued>(QUEUE)
    for (const it of items) {
      try { await memberAppCheckin(token, it.door, it.at, it.client_id); outbox.remove<Queued>(QUEUE, [it.client_id]) }
      catch (e) { if (isNetworkError(e)) break; outbox.remove<Queued>(QUEUE, [it.client_id]) }
    }
    setPending(outbox.list<Queued>(QUEUE).length)
    if (items.length) void load()
  }, [token, load])

  useEffect(() => { void load().then(flush) }, [load, flush])
  useEffect(() => {
    const on = () => { setOffline(false); void flush() }
    const off = () => setOffline(true)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [flush])

  const checkIn = useCallback(async (code: string) => {
    if (!token || !card) return
    const c = code.trim().toUpperCase()
    setBusy(true); setAsking(false)
    const client = uuid()
    try {
      const r = await memberAppCheckin(token, c, undefined, client)
      setResult(fromServer(r, card)); try { localStorage.setItem(LAST, new Date().toISOString()) } catch { /* ignore */ }
      void load()
    } catch (e) {
      if (!isNetworkError(e)) { setResult({ kind: 'bad', title: 'Could not check in', line: 'Please see the front desk.' }); setBusy(false); return }
      // no network: check the code and the membership on the phone, keep the check-in and send it later
      setOffline(true)
      if ((await sha256Hex(c)) !== card.door_hash) setResult({ kind: 'bad', title: 'Wrong door code', line: 'Scan the QR code at the gym door, or type the code printed on it.' })
      else if (!card.member.expires_on || card.member.expires_on < todayIn(card.gym.timezone)) setResult(unpaid(card))
      else {
        const last = (() => { try { return localStorage.getItem(LAST) } catch { return null } })()
        if (last && Date.now() - new Date(last).getTime() < 2 * 3600 * 1000) setResult({ kind: 'already', title: 'You’re already in', line: `Checked in at ${timeOnly(last)}.` })
        else {
          const at = new Date().toISOString()
          outbox.add<Queued>(QUEUE, { client_id: client, door: c, at }); setPending(outbox.list<Queued>(QUEUE).length)
          try { localStorage.setItem(LAST, at) } catch { /* ignore */ }
          setResult({ kind: 'queued', title: `Welcome, ${card.member.full_name.split(' ')[0]}!`, line: 'No network right now. Your check-in is saved on this phone and will be sent automatically.' })
        }
      }
    } finally { setBusy(false) }
  }, [token, card, load])

  // opened from the QR code at the door: check in straight away
  useEffect(() => {
    if (door && card && token && !autoDone.current) { autoDone.current = true; void checkIn(door) }
  }, [door, card, token, checkIn])

  if (!token || state === 'invalid') return <NoLink invalid={state === 'invalid'} fromDoor={!!door} />
  if (state === 'loading' || !card) return <div className="flex min-h-full items-center justify-center">{state === 'offline-empty' ? <p className="p-6 text-center">You’re offline. Open this once with network, then it works offline too.</p> : <Spinner />}</div>

  const m = card.member
  const today = navigator.onLine ? card.today : todayIn(card.gym.timezone)
  const paid = !!m.expires_on && m.expires_on >= today
  const daysLeft = paid ? Math.round((new Date(`${m.expires_on}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000) : 0
  const first = m.full_name.split(' ')[0]

  return (
    <div style={themeStyle(card.gym.brand_color, card.gym.brand_color_2 ?? card.gym.brand_color)} className="min-h-full bg-surface text-ink">
      <header className="pt-safe bg-brand px-5 pb-16 text-white">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3 pt-4">
          <span className="text-lg font-extrabold">{card.gym.name}</span>
          {(offline || pending > 0) && <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{offline ? 'Offline' : 'Sending…'}{pending ? ` · ${pending} waiting` : ''}</span>}
        </div>
      </header>
      <main className="mx-auto -mt-12 flex max-w-md flex-col gap-4 px-4 pb-10">
        <section className="overflow-hidden rounded-[24px] bg-white shadow-[0_14px_34px_rgba(15,23,42,0.12)]">
          <div className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#6B7A90]">Member #{m.member_no}</p>
              <p className="mt-1 truncate text-2xl font-black text-strong">{m.full_name}</p>
              <p className="mt-1 text-sm">{m.last_plan ?? 'Membership'}</p>
            </div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${paid ? 'bg-ok-bg text-ok' : 'bg-bad-bg text-bad'}`}>{paid ? 'PAID UP' : m.expires_on ? 'ENDED' : 'NOT PAID'}</span>
          </div>
          <div className="grid grid-cols-3 border-t border-[#EEF2F7] text-center">
            <div className="p-3"><p className="text-lg font-extrabold text-strong">{paid ? daysLeft : 0}</p><p className="text-[11px]">days left</p></div>
            <div className="border-x border-[#EEF2F7] p-3"><p className="text-lg font-extrabold text-strong">{m.visits}</p><p className="text-[11px]">visits</p></div>
            <div className="p-3"><p className="text-sm font-extrabold text-strong">{m.expires_on ? dateOnly(m.expires_on) : '—'}</p><p className="text-[11px]">{paid ? 'paid until' : 'ended'}</p></div>
          </div>
        </section>

        {result ? (
          <section role="status" className={`flex flex-col items-center rounded-[24px] p-6 text-center text-white ${result.kind === 'bad' ? 'bg-bad' : result.kind === 'already' ? 'bg-brand' : 'bg-ok'}`}>
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20"><Icon name={result.kind === 'bad' ? 'x' : 'check'} className="h-9 w-9" /></span>
            <p className="mt-3 text-2xl font-black">{result.title}</p>
            <p className="mt-1 text-sm text-white/90">{result.line}</p>
            <button type="button" onClick={() => setResult(null)} className="mt-4 min-h-11 rounded-xl bg-white/15 px-5 text-sm font-bold">Done</button>
          </section>
        ) : (
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className="flex min-h-[72px] items-center justify-center gap-3 rounded-[22px] bg-pop text-xl font-black text-on-pop shadow-lg active:scale-[0.98] disabled:opacity-60">
            {busy ? <Spinner small /> : <><Icon name="scan" className="h-7 w-7" />Check in</>}
          </button>
        )}
        {!paid && card.gym.phone && <a href={waLink(card.gym.phone, `Hi ${card.gym.name}, this is ${m.full_name} (member #${m.member_no}). I want to renew my membership.`)} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-[#1FA855] font-bold text-white"><Icon name="whatsapp" className="h-5 w-5" />Renew: message the gym</a>}
        {paid && daysLeft <= 3 && card.gym.phone && <a href={waLink(card.gym.phone, `Hi ${card.gym.name}, this is ${m.full_name} (member #${m.member_no}). I want to renew.`)} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-[18px] border-2 border-[#1FA855] font-bold text-[#178C46]"><Icon name="whatsapp" className="h-5 w-5" />Ends soon: renew on WhatsApp</a>}

        <section className="rounded-[22px] bg-white p-5">
          <h2 className="font-bold text-strong">Your last visits</h2>
          {card.recent.length === 0 ? <p className="mt-2 text-sm">No visits yet. Check in at the door, {first}!</p> : (
            <ul className="mt-2 divide-y divide-[#EEF2F7]">{card.recent.map((at) => <li key={at} className="flex justify-between py-2 text-sm"><span className="font-semibold text-strong">{dateOnly(at)}</span><span>{timeOnly(at)}</span></li>)}</ul>
          )}
        </section>
        {(card.gym.opening_hours || card.gym.address) && (
          <section className="rounded-[22px] bg-white p-5 text-sm">
            {card.gym.opening_hours && <p className="flex gap-2"><Icon name="clock" className="h-4 w-4 shrink-0" />{card.gym.opening_hours}</p>}
            {card.gym.address && <p className="mt-2 flex gap-2"><Icon name="home" className="h-4 w-4 shrink-0" />{[card.gym.address, card.gym.city].filter(Boolean).join(', ')}</p>}
          </section>
        )}
        <p className="text-center text-xs text-[#8A97AA]">Tip: add this page to your home screen. It works even with no data. · {PRODUCT.name}</p>
      </main>
      {asking && <DoorDialog onClose={() => setAsking(false)} onCode={(c) => void checkIn(c)} />}
    </div>
  )
}

function fromServer(r: CheckinResult, card: MemberCard): Result {
  const first = card.member.full_name.split(' ')[0]
  if (r.status === 'ok') return { kind: 'ok', title: `Welcome, ${first}!`, line: r.days_left != null && r.days_left <= 3 ? `Your membership ends ${r.days_left === 0 ? 'today' : `in ${r.days_left} days`}.` : 'Have a great session.' }
  if (r.status === 'already' || r.status === 'synced') return { kind: 'already', title: 'You’re already in', line: r.at ? `Checked in at ${timeOnly(r.at)}.` : 'This visit is already counted.' }
  if (r.status === 'wrong_door') return { kind: 'bad', title: 'Wrong door code', line: 'Scan the QR code at the gym door, or type the code printed on it.' }
  if (r.status === 'expired' || r.status === 'no_membership') return unpaid(card)
  return { kind: 'bad', title: 'Please see the front desk', line: 'We could not check you in.' }
}
const unpaid = (card: MemberCard): Result => ({ kind: 'bad', title: 'Please see the front desk', line: card.member.expires_on ? `Your membership ended ${dateOnly(card.member.expires_on)}.` : 'There is no paid membership on your card yet.' })

function DoorDialog({ onClose, onCode }: { onClose: () => void; onCode: (c: string) => void }) {
  const [code, setCode] = useState('')
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Door code">
      <form className="w-full max-w-sm rounded-[24px] bg-white p-5" onSubmit={(e) => { e.preventDefault(); if (code.trim().length >= 4) onCode(code) }}>
        <p className="text-lg font-extrabold text-strong">Check in</p>
        <p className="mt-1 text-sm">Scan the QR code at the gym door with your camera, or type the code printed under it.</p>
        <input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))} placeholder="ABC123" aria-label="Door code"
          className="mt-4 min-h-14 w-full rounded-xl border-[1.5px] border-[#DCE4EF] bg-[#F8FAFD] px-4 text-center font-mono text-2xl font-bold tracking-[0.3em] text-strong focus:border-brand focus:outline-none" />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl border-[1.5px] border-[#DCE4EF] font-bold text-strong">Cancel</button>
          <button type="submit" disabled={code.trim().length < 4} className="min-h-12 rounded-xl bg-brand font-bold text-white disabled:opacity-50">Check in</button>
        </div>
      </form>
    </div>
  )
}

function NoLink({ invalid, fromDoor }: { invalid: boolean; fromDoor: boolean }) {
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center p-6 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand text-pop"><Icon name="dumbbell" className="h-8 w-8" /></span>
      <h1 className="mt-5 text-2xl font-black text-strong">{invalid ? 'This member link no longer works' : 'Your member app'}</h1>
      <p className="mt-2">{invalid ? 'Ask the front desk to send you a new link on WhatsApp.' : fromDoor ? 'To check in with your phone, first open the personal link your gym sent you on WhatsApp. After that, scanning the door code checks you in.' : 'Ask the front desk to send you your personal member link on WhatsApp. Open it once and add it to your home screen.'}</p>
    </div>
  )
}
