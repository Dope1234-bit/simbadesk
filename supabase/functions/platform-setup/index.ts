// The SimbaDesk owner opens a one-time link and picks their own password; this makes their platform account.
// POST { token }            -> { email }        (is the link still good?)
// POST { token, password }  -> { ok, email }    (create the account, mark it platform admin, use up the link)
import { createClient } from 'npm:@supabase/supabase-js@2'

const EXTRA = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const allowedOrigin = (o: string) => EXTRA.includes(o) || /^https:\/\/simbadesk(-[a-z0-9-]+)?\.vercel\.app$/.test(o) || /^http:\/\/localhost:\d+$/.test(o)
function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const h: Record<string, string> = { Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
  if (allowedOrigin(origin)) h['Access-Control-Allow-Origin'] = origin
  return h
}
async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
}

export async function handler(req: Request): Promise<Response> {
  const cors = corsHeaders(req)
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'bad_request' }, 400) }
  const token = String(body.token ?? '')
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return json({ error: 'invalid_link' }, 400)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const hash = await sha256(token)
  const { data: row } = await admin.from('platform_setup').select('email, expires_at, used_at').eq('token_hash', hash).maybeSingle()
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) return json({ error: 'invalid_link' }, 410)
  if (body.password === undefined) return json({ email: row.email })

  const password = String(body.password ?? '')
  if (password.length < 12 || password.length > 72 || /^(.)\1+$/.test(password) || password.toLowerCase().includes(row.email.split('@')[0].toLowerCase())) return json({ error: 'weak_password' }, 400)
  // use the link up first, so it can never make two accounts
  const { data: claimed } = await admin.from('platform_setup').update({ used_at: new Date().toISOString() }).eq('token_hash', hash).is('used_at', null).select('email')
  if (!claimed?.length) return json({ error: 'invalid_link' }, 410)
  const release = () => admin.from('platform_setup').update({ used_at: null }).eq('token_hash', hash)
  // the account already exists (forgotten password): set the new password, but only for an existing platform admin
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  const existing = list?.users?.find((u) => (u.email ?? '').toLowerCase() === row.email.toLowerCase())
  if (existing) {
    const { data: pa } = await admin.from('platform_admins').select('user_id').eq('user_id', existing.id).maybeSingle()
    if (!pa) { await release(); return json({ error: 'account_exists' }, 400) }
    const { error: uErr } = await admin.auth.admin.updateUserById(existing.id, { password })
    if (uErr) { await release(); return json({ error: /weak|pwned|leak/i.test(uErr.message) ? 'weak_password' : 'create_failed' }, 400) }
    return json({ ok: true, email: row.email })
  }
  const { data: created, error } = await admin.auth.admin.createUser({ email: row.email, password, email_confirm: true })
  if (error || !created?.user) {
    await release()
    return json({ error: /weak|pwned|leak/i.test(error?.message ?? '') ? 'weak_password' : /exists|registered/i.test(error?.message ?? '') ? 'account_exists' : 'create_failed' }, 400)
  }
  const { error: pErr } = await admin.from('platform_admins').insert({ user_id: created.user.id })
  if (pErr) { await admin.auth.admin.deleteUser(created.user.id); await release(); return json({ error: 'create_failed' }, 500) }
  return json({ ok: true, email: row.email })
}

Deno.serve(handler)
