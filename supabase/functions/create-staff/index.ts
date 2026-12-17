// The owner or a front-desk manager (1) adds a staff login (trainer, front desk, or the owner) or
// (2) gives a staff member a new starter password. Runs on the server with the service role; the caller is checked
// from their own sign-in. A starter password is returned once, and the account stays locked until its holder
// chooses their own password at first sign-in.
import { createClient } from 'npm:@supabase/supabase-js@2'

const EXTRA = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const allowedOrigin = (o: string) => EXTRA.includes(o) || /^https:\/\/simbadesk(-[a-z0-9-]+)?\.vercel\.app$/.test(o) || /^http:\/\/localhost:\d+$/.test(o)
const RESERVED = new Set(['owner', 'admin', 'trainer', 'administrator', 'root', 'support', 'staff', 'simbadesk', 'system', 'user', 'test', 'demo', 'manager', 'accounts', 'member'])
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const h: Record<string, string> = { Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
  if (allowedOrigin(origin)) h['Access-Control-Allow-Origin'] = origin
  return h
}

function starterPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('') + '-7'
}

export async function handler(req: Request): Promise<Response> {
  const cors = corsHeaders(req)
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const raw = await req.text()
  if (raw.length > 2048) return json({ error: 'too_large' }, 413)
  let body: Record<string, unknown>
  try { body = JSON.parse(raw) } catch { return json({ error: 'invalid_json' }, 400) }

  const url = Deno.env.get('SUPABASE_URL')!
  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401)
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: u, error: uErr } = await asCaller.auth.getUser()
  if (uErr || !u?.user) return json({ error: 'unauthorized' }, 401)
  const { data: manager, error: mErr } = await asCaller.rpc('is_manager')
  if (mErr || manager !== true) return json({ error: 'forbidden' }, 403)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  // usernames belong to one gym: <username>@<gym-code>.simbadesk.local
  const { data: me } = await admin.from('profiles').select('gym_id, gyms(slug)').eq('id', u.user.id).maybeSingle()
  const slug = (me?.gyms as { slug?: string } | null)?.slug
  if (!slug || !me?.gym_id) return json({ error: 'forbidden' }, 403)
  const domain = `@${slug}.simbadesk.local`

  if (String(body.action ?? 'create') === 'reset') {
    const target = String(body.profile_id ?? '')
    if (!UUID_RE.test(target) || target === u.user.id) return json({ error: 'invalid_target' }, 400)
    const { data: prof } = await admin.from('profiles').select('id, full_name, role').eq('id', target).eq('gym_id', me.gym_id).maybeSingle()
    if (!prof) return json({ error: 'not_resettable' }, 403)
    // only the owner may reset the owner's login (checked before anything changes)
    const { data: mine } = await admin.from('profiles').select('role').eq('id', u.user.id).maybeSingle()
    if (prof.role === 'owner' && mine?.role !== 'owner') return json({ error: 'not_resettable' }, 403)
    const { data: au } = await admin.auth.admin.getUserById(target)
    const password = starterPassword()
    const { error: upErr } = await admin.auth.admin.updateUserById(target, { password })
    if (upErr) return json({ error: 'reset_failed' }, 500)
    const { error: gErr } = await admin.rpc('regate_account', { p_user: target, p_by: u.user.id })
    if (gErr) return json({ error: /not_resettable|forbidden/.test(gErr.message) ? 'not_resettable' : 'reset_failed' }, 500)
    return json({ ok: true, username: String(au?.user?.email ?? '').split('@')[0], password, full_name: prof.full_name })
  }

  const fullName = String(body.full_name ?? '').trim().replace(/\s+/g, ' ')
  const username = String(body.username ?? '').trim().toLowerCase()
  const role = ['trainer', 'admin', 'owner'].includes(String(body.role)) ? String(body.role) : 'trainer'
  if (fullName.length < 2 || fullName.length > 80 || /[\u0000-\u001f<>]/.test(fullName)) return json({ error: 'invalid_name' }, 400)
  if (!USERNAME_RE.test(username) || RESERVED.has(username)) return json({ error: 'invalid_username' }, 400)

  const password = starterPassword()
  const { data: created, error: cErr } = await admin.auth.admin.createUser({ email: username + domain, password, email_confirm: true })
  if (cErr || !created?.user) {
    if (/exists|already|registered|duplicate/i.test(`${cErr?.code ?? ''} ${cErr?.message ?? ''}`)) return json({ error: 'username_taken' }, 409)
    return json({ error: 'create_failed' }, 500)
  }
  const { error: pErr } = await admin.rpc('provision_staff', { p_user: created.user.id, p_full_name: fullName, p_created_by: u.user.id, p_role: role })
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id) // nothing half-made is left behind
    const known = pErr.message.match(/plan_limit_staff|gym_locked|owner_exists|forbidden/)
    return json({ error: known ? known[0] : 'create_failed' }, known ? 409 : 500)
  }
  return json({ ok: true, username, password, full_name: fullName, role })
}

Deno.serve(handler)
