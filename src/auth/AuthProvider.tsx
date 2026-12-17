import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { accountSetupState, amPlatformAdmin, getGymById, getMyProfile, type SetupState } from '../lib/api'
import type { Profile } from '../lib/types'
import { clearOffline, isNetError, setOfflineUser } from '../lib/offline'
import { getGym, loginEmail, savedGymCode, setGym } from '../lib/gym'

/** last known account, so the app can open with no network */
const PROFILE_KEY = (uid: string) => `sd.profile:${uid}`
const savedProfile = (uid: string): { p: Profile; st: SetupState | null } | null => { try { const r = localStorage.getItem(PROFILE_KEY(uid)); return r ? JSON.parse(r) : null } catch { return null } }
const saveProfile = (uid: string, p: Profile | null, st: SetupState | null) => { try { if (p) localStorage.setItem(PROFILE_KEY(uid), JSON.stringify({ p, st })); else localStorage.removeItem(PROFILE_KEY(uid)) } catch { /* blocked */ } }

interface AuthState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  profileError: boolean
  mustChange: boolean
  setup: SetupState | null
  /** a SimbaDesk team member (not tied to one gym) */
  isPlatformAdmin: boolean
  refreshGate: () => Promise<void>
  reloadGym: () => Promise<void>
  signIn: (username: string, password: string, gymCode?: string) => Promise<string | null>
  signOut: () => Promise<void>
}
const Ctx = createContext<AuthState | null>(null)

/** The front-desk kiosk stays signed in; everywhere else an unattended phone signs itself out. */
let kioskMode = false
export const setKioskMode = (on: boolean) => { kioskMode = on }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState(false)
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [loading, setLoading] = useState(true)
  const [isPlatformAdmin, setPlatformAdmin] = useState(false)

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); setProfileError(false); setSetup(null); setOfflineUser(null); setGym(null); setPlatformAdmin(false); return }
    setOfflineUser(s.user.id)
    try {
      const [p, st, admin] = await Promise.all([getMyProfile(s.user.id), accountSetupState().catch(() => null), amPlatformAdmin(s.user.id).catch(() => false)])
      if (p?.gym_id) { const g = await getGymById(p.gym_id).catch(() => getGym()); setGym(g) } else setGym(null)
      setPlatformAdmin(admin)
      setSetup(st)
      setProfile(p && p.active ? p : null)
      saveProfile(s.user.id, p && p.active ? p : null, st)
      setProfileError(false)
    } catch (e) {
      const saved = isNetError(e) ? savedProfile(s.user.id) : null
      if (saved) { setProfile(saved.p); setSetup(saved.st); setProfileError(false); return } // offline: open with the last known account
      setProfile(null)
      setProfileError(true)
    }
  }, [])

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return
      setSession(data.session)
      await loadProfile(data.session)
      if (alive) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      setSession(s)
      if (evt === 'TOKEN_REFRESHED') return
      // defer: calling supabase inside this callback can deadlock the auth client
      setTimeout(() => { void loadProfile(s) }, 0)
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [loadProfile])

  const signIn = useCallback(async (username: string, password: string, gymCode?: string) => {
    const code = gymCode ?? getGym()?.slug ?? savedGymCode()
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(username, code), password })
    return error ? (/fetch|network/i.test(error.message) ? 'No connection. Check your internet and try again.' : 'Wrong username or password.') : null // same message for every wrong login: no account guessing
  }, [])
  const refreshGate = useCallback(async () => {
    try { setSetup(await accountSetupState()) } catch { /* keep current value */ }
  }, [])
  const reloadGym = useCallback(async () => {
    const id = profile?.gym_id
    if (id) { try { const g = await getGymById(id); if (g) setGym(g) } catch { /* keep current */ } }
  }, [profile?.gym_id])
  const signOut = useCallback(async () => { clearOffline(); setOfflineUser(null); await supabase.auth.signOut().catch(() => {}); setProfile(null); setGym(null) }, [])

  // Shared front-desk phones: sign out after 30 minutes without any use (never while the kiosk screen is open).
  useEffect(() => {
    if (!session || !profile) return
    const limit = 30 * 60_000
    let last = Date.now()
    const touch = () => { last = Date.now() }
    const evts = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    evts.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const iv = window.setInterval(() => { if (!kioskMode && Date.now() - last > limit) { void signOut() } }, 30_000)
    return () => { evts.forEach((e) => window.removeEventListener(e, touch)); window.clearInterval(iv) }
  }, [session, profile, signOut])

  const mustChange = Boolean(setup?.must_change || setup?.needs_username)
  const value = useMemo(() => ({ loading, session, profile, profileError, mustChange, setup, isPlatformAdmin, refreshGate, reloadGym, signIn, signOut }),
    [loading, session, profile, profileError, mustChange, setup, isPlatformAdmin, refreshGate, reloadGym, signIn, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
