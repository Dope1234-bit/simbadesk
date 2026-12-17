// First sign-in: the person chooses their own display name, username and password.
// Runs on the server with the service role. It only works while the caller's account is still unfinished
// (starter password not yet changed, or a starter username like "owner"), and re-checks the current password first.
import { createClient } from 'npm:@supabase/supabase-js@2'

const EXTRA = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const allowedOrigin = (o: string) => EXTRA.includes(o) || /^https:\/\/simbadesk(-[a-z0-9-]+)?\.vercel\.app$/.test(o) || /^http:\/\/localhost:\d+$/.test(o)
const RESERVED = new Set(['owner', 'admin', 'trainer', 'administrator', 'root', 'support', 'staff', 'simbadesk', 'system', 'user', 'test', 'demo', 'manager', 'accounts', 'member'])
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const h: Record<string, string> = { Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
  if (allowedOrigin(origin)) h['Access-Control-Allow-Origin'] = origin
  return h
}

export async function handler(req: Request): Promise<Response> {
  const cors = corsHeaders(req)
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const raw = await req.text()
  if (raw.length > 4096) return json({ error: 'too_large' }, 413)
  let body: Record<string, unknown>
  try { body = JSON.parse(raw) } catch { return json({ error: 'invalid_json' }, 400) }

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401)
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: u, error: uErr } = await asCaller.auth.getUser()
  if (uErr || !u?.user?.email) return json({ error: 'unauthorized' }, 401)
  const user = u.user

  // only while setup is still needed (decided by the database, not the browser)
  const { data: state, error: sErr } = await asCaller.rpc('account_setup_state')
  if (sErr || !state) return json({ error: 'state_failed' }, 500)
  if (!state.must_change && !state.needs_username) return json({ error: 'setup_not_needed' }, 403)

  const fullName = String(body.full_name ?? '').trim().replace(/\s+/g, ' ')
  const username = String(body.username ?? '').trim().toLowerCase()
  const current = String(body.current_password ?? '')
  const next = body.new_password === undefined || body.new_password === null || body.new_password === '' ? null : String(body.new_password)

  if (fullName.length < 2 || fullName.length > 80 || /[\u0000-\u001f<>]/.test(fullName)) return json({ error: 'invalid_name' }, 400)
  if (!USERNAME_RE.test(username)) return json({ error: 'invalid_username' }, 400)
  if (RESERVED.has(username)) return json({ error: 'reserved_username' }, 400)
  if (!current) return json({ error: 'wrong_password' }, 403)
  if (state.must_change && next === null) return json({ error: 'password_required' }, 400)
  if (next !== null) {
    if (next.length < 10 || next.length > 72) return json({ error: 'weak_password' }, 400)
    if (next === current || /^(.)\1+$/.test(next) || (username.length >= 4 && next.toLowerCase().includes(username))) return json({ error: 'weak_password' }, 400)
  }

  // re-check the current password before touching anything
  const plain = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: pwErr } = await plain.auth.signInWithPassword({ email: user.email!, password: current })
  if (pwErr) return json({ error: 'wrong_password' }, 403)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: me } = await admin.from('profiles').select('gym_id, gyms(slug)').eq('id', user.id).maybeSingle()
  const slug = (me?.gyms as { slug?: string } | null)?.slug
  if (!slug) return json({ error: 'forbidden' }, 403)
  const email = `${username}@${slug}.simbadesk.local`
  const patch: Record<string, unknown> = { email_confirm: true }
  if (email !== user.email) patch.email = email
  if (next !== null) patch.password = next
  const { error: upErr } = await admin.auth.admin.updateUserById(user.id, patch)
  if (upErr) {
    const msg = `${upErr.code ?? ''} ${upErr.message ?? ''}`
    if (/exists|already|registered|duplicate/i.test(msg)) return json({ error: 'username_taken' }, 409)
    if (/weak|pwned|leak|compromis/i.test(msg)) return json({ error: 'weak_password' }, 422)
    return json({ error: 'update_failed' }, 500)
  }
  // display name and audit entry: the login is already changed, so a failure here is reported but not fatal
  const { error: fErr } = await admin.rpc('finish_first_login', { p_user: user.id, p_full_name: fullName, p_username: username })
  return json({ ok: true, email, name_saved: !fErr })
}

Deno.serve(handler)
