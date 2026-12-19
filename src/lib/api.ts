import { supabase } from './supabase'
import { GYM_COLUMNS, type Gym } from './gym'
import type {
  AuditEvent, Checkin, CheckinResult, Dashboard, Expense, ExpenseCategory, Followup, FollowupQueue, Lead, Member, MemberFilter, MonthRow,
  Payment, PaymentInput, Plan, Profile, Report,
} from './types'

function unwrap<T>(res: { data: T | null; error: { message: string; details?: string; hint?: string } | null }): T {
  if (res.error) throw Object.assign(new Error(res.error.message), { details: res.error.details, hint: res.error.hint })
  return res.data as T
}
const rpc = async <T,>(fn: string, args?: Record<string, unknown>) => unwrap(await supabase.rpc(fn, args)) as T

/** Server functions answer { error: 'code' }; the code becomes the error message (mapped to words in errors.ts). */
async function fnCall<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let code = 'request_failed'
    try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) code = String(b.error) } catch { /* not json */ }
    throw new Error(code)
  }
  return data as T
}

export const PAGE_SIZE = 30

// ------------------------------------------------------------- the signed-in person and their gym
export const getMyProfile = async (uid: string) =>
  unwrap(await supabase.from('profiles').select('id,gym_id,full_name,role,phone,active').eq('id', uid).maybeSingle()) as Profile | null
export const getGymById = async (id: string) => unwrap(await supabase.from('gyms').select(GYM_COLUMNS).eq('id', id).maybeSingle()) as Gym | null
export const amPlatformAdmin = async (uid: string) => Boolean((await supabase.from('platform_admins').select('user_id').eq('user_id', uid).maybeSingle()).data)
export interface SetupState { must_change: boolean; needs_username: boolean; username: string | null }
export const accountSetupState = () => rpc<SetupState>('account_setup_state')
export const firstLoginSetup = (input: { full_name: string; username: string; current_password: string; new_password?: string }) =>
  fnCall<{ ok: true; email: string; name_saved: boolean }>('first-login-setup', input)

// ------------------------------------------------------------- staff
export const listStaff = async () =>
  unwrap(await supabase.from('profiles').select('id,gym_id,full_name,role,phone,active,created_at').order('active', { ascending: false }).order('role').order('full_name')) as Profile[]
export interface IssuedLogin { ok: true; username: string; password: string; full_name: string }
export const createStaff = (input: { full_name: string; username: string; role: 'owner' | 'admin' | 'trainer' }) => fnCall<IssuedLogin>('create-staff', { action: 'create', ...input })
export const resetStaff = (profileId: string) => fnCall<IssuedLogin>('create-staff', { action: 'reset', profile_id: profileId })
export const setStaffActive = (id: string, active: boolean) => rpc<Profile>('set_staff_active', { p_id: id, p_active: active })

// ------------------------------------------------------------- members
export const listMembers = (q: string, filter: MemberFilter, page = 0, size = PAGE_SIZE) =>
  rpc<{ rows: Member[]; total: number; today: string }>('list_members', { p_q: q || null, p_filter: filter, p_limit: size, p_offset: page * size })
export const getMember = async (id: string) => unwrap(await supabase.from('members').select('*').eq('id', id).maybeSingle()) as Member | null
export interface MemberInput {
  full_name: string; phone: string; gender?: string | null; birthday?: string | null; goal?: string | null; emergency_name?: string; emergency_phone?: string
  notes?: string; source?: string; joined_on?: string; allow_duplicate?: boolean; payment?: Omit<PaymentInput, 'key'> & { key: string }
}
export const addMember = (p: MemberInput) => rpc<{ id: string; payment: Payment | null }>('add_member', { p })
export const updateMember = (id: string, p: Partial<MemberInput>) => rpc<Member>('update_member', { p_id: id, p })
export const setMemberArchived = (id: string, archived: boolean, reason?: string) => rpc<Member>('set_member_archived', { p_id: id, p_archived: archived, p_reason: reason ?? null })
export const memberPayments = async (memberId: string) =>
  unwrap(await supabase.from('payments').select('*').eq('member_id', memberId).order('created_at', { ascending: false }).limit(100)) as Payment[]
export const memberCheckins = async (memberId: string, limit = 30) =>
  unwrap(await supabase.from('checkins').select('id,member_id,checked_in_at,local_date,method,unpaid').eq('member_id', memberId).order('checked_in_at', { ascending: false }).limit(limit)) as Checkin[]
export const memberFollowups = async (memberId: string) =>
  unwrap(await supabase.from('followups').select('id,kind,member_id,lead_id,sent_at,sent_by').eq('member_id', memberId).order('sent_at', { ascending: false }).limit(30)) as Followup[]
export async function memberNames(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {}
  const rows = unwrap(await supabase.from('members').select('id,full_name').in('id', ids)) as { id: string; full_name: string }[]
  return Object.fromEntries(rows.map((r) => [r.id, r.full_name]))
}

// ------------------------------------------------------------- payments
export const recordPayment = (memberId: string, p: PaymentInput) => rpc<Payment>('record_payment', { p_member: memberId, p })
export const voidPayment = (id: string, reason: string) => rpc<Payment>('void_payment', { p_id: id, p_reason: reason })
export async function listPayments(from: string, to: string, page = 0) {
  const res = await supabase.from('payments').select('*, members(full_name,phone,member_no)', { count: 'exact' })
    .gte('paid_on', from).lte('paid_on', to).order('created_at', { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  if (res.error) throw res.error
  return { rows: res.data as Payment[], total: res.count ?? 0 }
}
export const getPayment = async (id: string) =>
  unwrap(await supabase.from('payments').select('*, members(full_name,phone,member_no)').eq('id', id).maybeSingle()) as Payment | null
export async function paymentTotals(from: string, to: string) {
  const rows = unwrap(await supabase.from('payments').select('amount,method,status').gte('paid_on', from).lte('paid_on', to).eq('status', 'recorded').limit(5000)) as { amount: string; method: string }[]
  const byMethod: Record<string, number> = {}
  let total = 0
  for (const r of rows) { const a = Number(r.amount); total += a; byMethod[r.method] = (byMethod[r.method] ?? 0) + a }
  return { total, count: rows.length, byMethod }
}

// ------------------------------------------------------------- check-ins
export const checkIn = (memberId: string, force = false, method: 'desk' | 'kiosk' = 'desk') => rpc<CheckinResult>('check_in', { p_member: memberId, p_force: force, p_method: method })
// ---- offline door tablet and the members' app ----
export interface RosterEntry { id: string; k: string; name: string; no: number; exp: string | null }
export const kioskRoster = () => rpc<RosterEntry[]>('kiosk_roster')
export interface SyncItem { member_id: string; at: string; client_id: string }
export const checkinSync = (items: SyncItem[]) => rpc<(CheckinResult & { client_id: string })[]>('checkin_sync', { p_items: items })
export const memberAppLink = (memberId: string) => rpc<string>('member_app_link', { p_member: memberId })
export const gymNewDoorCode = () => rpc<string>('gym_new_door_code')
export interface MemberCard {
  today: string
  door_hash: string
  gym: { name: string; slug: string; brand_color: string; brand_color_2: string | null; phone: string | null; address: string | null; city: string | null; opening_hours: string | null; currency: string; timezone: string }
  member: { full_name: string; member_no: number; expires_on: string | null; last_plan: string | null; visits: number; last_checkin_at: string | null; joined_on: string }
  recent: string[]
}
export const memberApp = (token: string) => rpc<MemberCard>('member_app', { p_token: token })
export const memberAppCheckin = (token: string, door: string, at?: string, client?: string) =>
  rpc<CheckinResult>('member_app_checkin', { p_token: token, p_door: door, p_at: at ?? null, p_client: client ?? null })
export const kioskFind = (phone: string) => rpc<{ id: string; name: string; member_no: number; paid: boolean; expires_on: string | null }[]>('kiosk_find', { p_phone: phone })
export const checkinsOn = async (date: string) =>
  unwrap(await supabase.from('checkins').select('id,member_id,checked_in_at,local_date,method,unpaid,members(full_name,member_no)').eq('local_date', date).order('checked_in_at', { ascending: false }).limit(200)) as unknown as Checkin[]

// ------------------------------------------------------------- membership plans
export const listPlans = async () => unwrap(await supabase.from('membership_plans').select('*').order('active', { ascending: false }).order('sort').order('price')) as Plan[]
export const upsertPlan = (p: Partial<Plan> & { id?: string }) => rpc<Plan>('upsert_plan', { p })

// ------------------------------------------------------------- leads and the public join page
export const listLeads = async () => unwrap(await supabase.from('leads').select('*').order('created_at', { ascending: false }).limit(300)) as Lead[]
export const addLead = (p: Partial<Lead>) => rpc<Lead>('add_lead', { p })
export const updateLead = (id: string, p: Partial<Lead>) => rpc<Lead>('update_lead', { p_id: id, p })
export const convertLead = (id: string, p: Partial<MemberInput> = {}) => rpc<{ id: string; payment: Payment | null }>('convert_lead', { p_id: id, p })
export interface PublicGym {
  name: string; tagline: string | null; brand_color: string; brand_color_2: string | null; city: string | null; address: string | null
  opening_hours: string | null; phone: string | null; currency: string; accepting: boolean
  plans: { name: string; duration_value: number; duration_unit: Plan['duration_unit']; price: number; description: string | null }[]
}
export const publicGym = async (slug: string): Promise<PublicGym | null> => {
  const { data, error } = await supabase.rpc('gym_public', { p_slug: slug })
  if (error) throw error
  return (data as PublicGym | null) ?? null
}
export const publicJoin = (slug: string, p: Record<string, string>) => rpc<{ ok: true; gym: string; phone: string | null }>('public_join', { p_slug: slug, p })
export interface GymBrand { name: string; tagline: string | null; brand_color: string; brand_color_2: string | null }
export const gymBrand = async (code: string): Promise<GymBrand | null> => {
  const { data, error } = await supabase.rpc('gym_brand', { p_slug: code })
  return error ? null : ((data as GymBrand | null) ?? null)
}
export const gymCodeAvailable = (code: string) => rpc<boolean>('gym_code_available', { p_slug: code })

// ------------------------------------------------------------- WhatsApp follow-ups
export const followupQueue = () => rpc<FollowupQueue>('followup_queue')
export const logFollowup = (kind: string, memberId: string | null, leadId: string | null = null) => rpc<null>('log_followup', { p_kind: kind, p_member: memberId, p_lead: leadId })

// ------------------------------------------------------------- expenses
export const listExpenses = async (from: string, to: string) =>
  unwrap(await supabase.from('expenses').select('*').gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(500)) as Expense[]
export const addExpense = (p: { category: ExpenseCategory; description: string; amount: string; spent_on: string; key: string }) => rpc<Expense>('add_expense', { p })
export const voidExpense = (id: string, reason: string) => rpc<Expense>('void_expense', { p_id: id, p_reason: reason })

// ------------------------------------------------------------- dashboard and reports
export const gymDashboard = () => rpc<Dashboard>('gym_dashboard')
export const gymReport = (from: string, to: string) => rpc<Report>('gym_report', { p_from: from, p_to: to })
export const revenueMonths = (n = 6) => rpc<MonthRow[]>('revenue_months', { p_months: n })
export async function listAudit(page = 0) {
  const res = await supabase.from('audit_events').select('id,occurred_at,actor_name,actor_role,action,entity_type,entity_id,before_data,after_data,reason', { count: 'exact' })
    .order('occurred_at', { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  if (res.error) throw res.error
  return { rows: res.data as AuditEvent[], total: res.count ?? 0 }
}

// ------------------------------------------------------------- the gym's own details
export interface GymProfileInput { name?: string; tagline?: string; brand_color?: string; brand_color_2?: string; city?: string; address?: string; phone?: string; email?: string; review_link?: string; opening_hours?: string; currency?: string }
export const updateGymProfile = (p: GymProfileInput) => rpc<Partial<Gym>>('update_gym_profile', { p })
export const updateTemplates = (p: Record<string, string>) => rpc<Record<string, string>>('update_templates', { p })
export interface Onboarding { onboarded: boolean; has_details: boolean; plans: number; members: number; staff: number; trial_ends_at: string; status: string; plan: string }
export const gymOnboarding = () => rpc<Onboarding | null>('gym_onboarding')
export const finishOnboarding = () => rpc<null>('finish_onboarding')

// ------------------------------------------------------------- sign-up
export interface SignupInput { gym_name: string; code: string; owner_name: string; username: string; password: string; phone: string; city?: string; website?: string; role?: 'owner' | 'admin'; brand_color?: string; brand_color_2?: string }
export async function signupGym(input: SignupInput): Promise<{ ok: true; code: string; username: string } | { error: string }> {
  try { return await fnCall<{ ok: true; code: string; username: string }>('signup-gym', input as unknown as Record<string, unknown>) } catch (e) { return { error: e instanceof Error ? e.message : 'create_failed' } }
}

// ------------------------------------------------------------- SimbaDesk plans and billing
export interface SaasPlan { code: 'starter' | 'growth' | 'pro'; name: string; price_usd: string; max_members: number | null; max_staff: number | null; sort: number }
export interface Limits { plan: string; status: string; trial_ends_at: string; paid_until: string | null; past_due_since: string | null; max_members: number | null; max_staff: number | null; members: number; staff: number }
export interface BillingPayment { id: string; reference: string; plan: string; months: number; amount: string; status: 'review' | 'paid' | 'failed'; ecocash_ref: string | null; review_note: string | null; created_at: string; paid_at: string | null; period_end: string | null }
export const listSaasPlans = async () => unwrap(await supabase.from('saas_plans').select('*').order('sort')) as SaasPlan[]
export const gymLimits = () => rpc<Limits | null>('gym_limits')
export const listBillingPayments = async () =>
  unwrap(await supabase.from('billing_payments').select('id,reference,plan,months,amount,status,ecocash_ref,review_note,created_at,paid_at,period_end').order('created_at', { ascending: false }).limit(24)) as BillingPayment[]
export const submitEcocashPayment = (plan: string, months: number, ref: string, phone: string) =>
  rpc<{ reference: string; amount: number; status: string }>('billing_submit_ecocash', { p_plan: plan, p_months: months, p_ref: ref, p_phone: phone })

// ------------------------------------------------------------- the SimbaDesk team
export interface PlatformGym { id: string; name: string; slug: string; city: string | null; phone: string | null; plan: string; status: string; trial_ends_at: string; paid_until: string | null; created_at: string; onboarded: boolean; owner_name: string | null; staff: number; members: number; paid_members: number; checkins_30d: number; last_activity: string | null; paid_total: string }
export interface PlatformSummary { gyms: number; trial: number; active: number; past_due: number; locked: number; suspended: number; mrr_usd: string; paid_30d_usd: string; pending: number; signups_30d: number }
export interface PendingPayment { id: string; gym_name: string; gym_slug: string; plan: string; months: number; amount: string; phone: string; ecocash_ref: string; created_at: string }
export interface PlatformStaff { id: string; full_name: string; role: 'owner' | 'admin'; username: string; active: boolean }
export const platformGyms = () => rpc<PlatformGym[]>('platform_gyms')
export const platformSummary = () => rpc<PlatformSummary>('platform_summary')
export const platformUpdateGym = (gym: string, action: 'suspend' | 'unsuspend' | 'extend_trial' | 'grant_days', reason: string, days?: number) =>
  rpc<unknown>('platform_update_gym', { p_gym: gym, p_action: action, p_reason: reason, p_days: days ?? null })
export const platformPendingPayments = () => rpc<PendingPayment[]>('platform_pending_payments')
export const platformReviewPayment = (id: string, approve: boolean, note?: string) => rpc<string>('platform_review_payment', { p_payment: id, p_approve: approve, p_note: note ?? null })
export const platformGymStaff = (gym: string) => rpc<PlatformStaff[]>('platform_gym_staff', { p_gym: gym })
export const platformResetLogin = (userId: string) => fnCall<{ username: string; password: string; full_name: string; role: string; code: string }>('platform-reset', { user_id: userId })
export const platformSetupCheck = (token: string) => fnCall<{ email: string }>('platform-setup', { token })
export const platformSetupFinish = (token: string, password: string) => fnCall<{ ok: true; email: string }>('platform-setup', { token, password })
