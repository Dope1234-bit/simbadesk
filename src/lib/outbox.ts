/**
 * Check-ins made with no network wait here (in this browser) and are sent when the connection is back.
 * Each one carries its own id, so sending it twice still counts once on the server.
 */
const read = <T,>(key: string): T[] => {
  try { return JSON.parse(localStorage.getItem(key) ?? '[]') as T[] } catch { return [] }
}
const write = <T,>(key: string, items: T[]) => {
  try { localStorage.setItem(key, JSON.stringify(items)) } catch { /* storage full or blocked: nothing more we can do offline */ }
  window.dispatchEvent(new CustomEvent('sd:outbox', { detail: key }))
}

export const outbox = {
  list: <T,>(key: string) => read<T>(key),
  add: <T,>(key: string, item: T) => write(key, [...read<T>(key), item]),
  remove: <T extends { client_id: string },>(key: string, ids: string[]) => write(key, read<T>(key).filter((i) => !ids.includes(i.client_id))),
}

/** A network failure (worth trying again later), as opposed to the server answering no. */
export const isNetworkError = (e: unknown) => {
  if (!navigator.onLine) return true
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
  return /failed to fetch|network|load failed|timeout|offline/i.test(m)
}

export const sha256Hex = async (text: string) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const cacheGet = <T,>(key: string): T | null => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null } catch { return null }
}
export const cacheSet = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ }
}
