/**
 * Saved copies: every page the user opens is kept on this phone, so with no network the app still shows the last copy
 * (marked as saved). Changes always need the network. Everything kept here belongs to the signed-in user and is wiped
 * on sign-out.
 */
const CACHE = 'sd.cache:'
const MAX_ENTRY = 400_000 // characters; bigger answers are simply not kept
const MAX_ENTRIES = 80

let user: string | null = null
export const setOfflineUser = (id: string | null) => { user = id }

export function isNetError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e ?? '')
  return /Failed to fetch|NetworkError|Load failed|fetch failed|Network request failed|ERR_INTERNET|ERR_NETWORK/i.test(m)
}

const store = () => { try { return window.localStorage } catch { return null } }
const read = <T,>(k: string, fallback: T): T => { try { const r = store()?.getItem(k); return r ? JSON.parse(r) as T : fallback } catch { return fallback } }

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }
export const cacheKey = (src: string, deps: unknown[]) => { try { return hash(src + '|' + JSON.stringify(deps)) } catch { return null } }

interface Entry<T> { v: T; at: number }
export function cacheGet<T>(k: string | null): Entry<T> | null {
  if (!k || !user) return null
  return read<Entry<T> | null>(`${CACHE}${user}:${k}`, null)
}
export function cacheSet(k: string | null, v: unknown) {
  if (!k || !user) return
  let raw: string
  try { raw = JSON.stringify({ v, at: Date.now() }) } catch { return }
  if (raw.length > MAX_ENTRY) return
  const s = store(); if (!s) return
  const prefix = `${CACHE}${user}:`
  try { s.setItem(prefix + k, raw) } catch { prune(prefix, 20); try { s.setItem(prefix + k, raw) } catch { /* give up quietly */ } }
  if (Math.random() < 0.1) prune(prefix, MAX_ENTRIES)
}
function prune(prefix: string, keep: number) {
  const s = store(); if (!s) return
  const rows: { k: string; at: number }[] = []
  for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k?.startsWith(prefix)) rows.push({ k, at: read<Entry<unknown> | null>(k, null)?.at ?? 0 }) }
  rows.sort((a, b) => b.at - a.at).slice(keep).forEach((r) => s.removeItem(r.k))
}

/** Sign-out wipes the saved copies (member lists, money pages) from this phone. */
export function clearOffline() {
  const s = store(); if (!s) return
  const gone: string[] = []
  for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && (k.startsWith(CACHE) || k.startsWith('sd.profile:'))) gone.push(k) }
  gone.forEach((k) => s.removeItem(k))
}
