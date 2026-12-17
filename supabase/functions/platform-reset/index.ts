// The SimbaDesk team resets a gym owner's (or front-desk manager's) password after confirming who they are on WhatsApp.
// The caller must be a platform admin. A one-time starter password is returned once; the person must choose their own
// at the next sign-in.
import { createClient } from 'npm:@supabase/supabase-js@2'

const EXTRA = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const allowedOrigin = (o: string) => EXTRA.includes(o) || /^https:\/\/simbadesk(-[a-z0-9-]+)?\.vercel\.app$/.test(o) || /^http:\/\/localhost:\d+$/.test(o)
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
  const url = Deno.env.get('SUPABASE_URL')!
  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401)
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: u, error: uErr } = await asCaller.auth.getUser()
  if (uErr || !u?.user) return json({ error: 'unauthorized' }, 401)
  const { data: isAdmin } = await asCaller.rpc('is_platform_admin')
  if (isAdmin !== true) return json({ error: 'forbidden' }, 403)

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'bad_request' }, 400) }
  const target = String(body.user_id ?? '')
  if (!UUID_RE.test(target)) return json({ error: 'invalid_target' }, 400)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: prof } = await admin.from('profiles').select('role').eq('id', target).maybeSingle()
  if (!prof || !['owner', 'admin'].includes(prof.role)) return json({ error: 'not_resettable' }, 403)
  const password = starterPassword()
  const { data: au } = await admin.auth.admin.getUserById(target)
  const { error: upErr } = await admin.auth.admin.updateUserById(target, { password })
  if (upErr) return json({ error: 'reset_failed' }, 500)
  const { data: info, error: gErr } = await admin.rpc('platform_regate', { p_user: target, p_by: u.user.id })
  if (gErr) return json({ error: 'reset_failed' }, 500)
  return json({ ok: true, username: String(au?.user?.email ?? '').split('@')[0], password, ...(info as Record<string, string>) })
}

Deno.serve(handler)
