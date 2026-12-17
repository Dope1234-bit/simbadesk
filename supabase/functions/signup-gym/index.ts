// Public sign-up: a gym creates its own SimbaDesk account and starts a 14-day free trial.
// Runs on the server with the service role. The person signing up chooses their own password here.
import { createClient } from 'npm:@supabase/supabase-js@2'

const EXTRA = (Deno.env.get('APP_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const allowedOrigin = (o: string) => EXTRA.includes(o) || /^https:\/\/simbadesk(-[a-z0-9-]+)?\.vercel\.app$/.test(o) || /^http:\/\/localhost:\d+$/.test(o)
const RESERVED = new Set(['owner', 'admin', 'trainer', 'administrator', 'root', 'support', 'staff', 'simbadesk', 'system', 'user', 'test', 'demo', 'manager', 'accounts', 'member'])
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/
const CODE_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/
const PHONE_OK = (p: string) => { const d = p.replace(/\D/g, ''); return /^(263|0)7[1-8][0-9]{7}$/.test(d) || /^[1-9][0-9]{9,14}$/.test(d) }

// a light brake against scripted sign-ups: 5 per address per hour (per running instance)
const hits = new Map<string, number[]>()
function limited(ip: string): boolean {
  const now = Date.now(); const list = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000)
  list.push(now); hits.set(ip, list)
  return list.length > 5
}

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
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (limited(ip)) return json({ error: 'too_many' }, 429)

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'bad_request' }, 400) }
  if (String(body.website ?? '') !== '') return json({ error: 'bad_request' }, 400) // hidden field: only bots fill it in

  const gymName = String(body.gym_name ?? '').trim().replace(/\s+/g, ' ')
  const code = String(body.code ?? '').trim().toLowerCase()
  const ownerName = String(body.owner_name ?? '').trim().replace(/\s+/g, ' ')
  const username = String(body.username ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  const phone = String(body.phone ?? '').trim().slice(0, 30)
  const city = String(body.city ?? '').trim().slice(0, 60)
  const role = body.role === 'admin' ? 'admin' : 'owner'   // the person signing up: the owner or the front-desk manager
  if (gymName.length < 2 || gymName.length > 120 || /[\u0000-\u001f<>]/.test(gymName)) return json({ error: 'invalid_gym_name' }, 400)
  if (!CODE_RE.test(code)) return json({ error: 'invalid_code' }, 400)
  if (!PHONE_OK(phone)) return json({ error: 'invalid_phone' }, 400)   // the gym's WhatsApp number
  if (ownerName.length < 2 || ownerName.length > 80 || /[\u0000-\u001f<>]/.test(ownerName)) return json({ error: 'invalid_name' }, 400)
  if (!USERNAME_RE.test(username) || RESERVED.has(username)) return json({ error: 'invalid_username' }, 400)
  if (password.length < 10 || password.length > 72 || /^(.)\1+$/.test(password) || password.toLowerCase().includes(username)) return json({ error: 'weak_password' }, 400)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: free } = await admin.rpc('gym_code_available', { p_slug: code })
  if (free !== true) return json({ error: 'code_taken' }, 409)

  const email = `${username}@${code}.simbadesk.local`
  const { data: created, error: cErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (cErr || !created?.user) {
    const msg = `${cErr?.code ?? ''} ${cErr?.message ?? ''}`
    if (/weak|pwned|leak|compromis/i.test(msg)) return json({ error: 'weak_password' }, 422)
    if (/exists|already|registered|duplicate/i.test(msg)) return json({ error: 'code_taken' }, 409)
    return json({ error: 'create_failed' }, 500)
  }
  const { data: gymId, error: sErr } = await admin.rpc('signup_gym', { p_owner: created.user.id, p_gym_name: gymName, p_slug: code, p_owner_name: ownerName, p_phone: phone || null, p_city: city || null, p_role: role })
  if (sErr) {
    await admin.auth.admin.deleteUser(created.user.id) // nothing half-made is left behind
    const taken = /code_taken/.test(sErr.message)
    return json({ error: taken ? 'code_taken' : 'create_failed' }, taken ? 409 : 500)
  }
  // the colours picked during sign-up (only real colours are kept)
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null)
  const c1 = hex(body.brand_color), c2 = hex(body.brand_color_2)
  if (c1 || c2) await admin.from('gyms').update({ ...(c1 ? { brand_color: c1 } : {}), ...(c2 ? { brand_color_2: c2 } : {}) }).eq('id', gymId)
  return json({ ok: true, gym_id: gymId, code, username, role })
}

Deno.serve(handler)
