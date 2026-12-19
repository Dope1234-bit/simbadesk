export type AppRole = 'owner' | 'admin' | 'trainer'
export const ROLE_NAME: Record<AppRole, string> = { owner: 'Owner', admin: 'Front desk / manager', trainer: 'Trainer' }

export interface Profile { id: string; gym_id: string; full_name: string; role: AppRole; phone: string | null; active: boolean; created_at?: string }

export type Goal = 'lose_weight' | 'build_muscle' | 'get_fitter' | 'other'
export const GOAL_LABEL: Record<Goal, string> = { lose_weight: 'Lose weight', build_muscle: 'Build muscle', get_fitter: 'Get fitter', other: 'Other' }
export type Source = 'walk_in' | 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'referral' | 'join_link' | 'other'
export const SOURCE_LABEL: Record<Source, string> = { walk_in: 'Walk-in', whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', referral: 'Referred by a member', join_link: 'Join page', other: 'Other' }

export interface Member {
  id: string; member_no: number; full_name: string; phone: string; gender: 'male' | 'female' | null; birthday: string | null
  goal: Goal | null; emergency_name?: string | null; emergency_phone?: string | null; notes?: string | null; source?: Source
  status: 'active' | 'archived'; joined_on: string; expires_on: string | null; last_plan: string | null
  last_checkin_at: string | null; visits: number; created_at?: string
}
export type MemberFilter = 'all' | 'active' | 'expiring' | 'expired' | 'none' | 'archived'

export type DurationUnit = 'day' | 'week' | 'month' | 'year'
export interface Plan {
  id: string; name: string; duration_value: number; duration_unit: DurationUnit; price: string | number
  description: string | null; active: boolean; public: boolean; sort: number
}

export type PayMethod = 'cash' | 'ecocash' | 'onemoney' | 'innbucks' | 'bank' | 'card' | 'other'
export const METHOD_LABEL: Record<PayMethod, string> = { cash: 'Cash', ecocash: 'EcoCash', onemoney: 'OneMoney', innbucks: 'InnBucks', bank: 'Bank transfer', card: 'Card / swipe', other: 'Other' }
export interface Payment {
  id: string; receipt_no: string; member_id: string; plan_id: string | null; plan_name: string; amount: string | number; method: PayMethod
  reference: string | null; starts_on: string; ends_on: string; paid_on: string; note: string | null; status: 'recorded' | 'voided'
  void_reason: string | null; voided_at: string | null; recorded_by: string | null; created_at: string
  member_name?: string; member_phone?: string; members?: { full_name: string; phone: string; member_no: number } | null
}
export interface PaymentInput {
  plan_id?: string | null; plan_name?: string; duration_value?: number; duration_unit?: DurationUnit
  amount?: string; method: PayMethod; reference?: string; starts_on?: string; paid_on?: string; note?: string; key: string
}

export interface Checkin { id: number; member_id: string; checked_in_at: string; local_date: string; method: 'desk' | 'kiosk'; unpaid: boolean; members?: { full_name: string; member_no: number } | null }
export interface CheckinResult { status: 'ok' | 'already' | 'expired' | 'no_membership' | 'wrong_door' | 'gym_locked' | 'synced' | 'too_old' | 'archived' | 'member_not_found'; member: string; member_no: number; expires_on: string | null; paid: boolean; visits?: number; days_left?: number | null; at?: string }

export type LeadStatus = 'new' | 'contacted' | 'trial_booked' | 'trial_done' | 'joined' | 'lost'
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = { new: 'New', contacted: 'Contacted', trial_booked: 'Trial booked', trial_done: 'Trial done', joined: 'Joined', lost: 'Not interested' }
export interface Lead {
  id: string; full_name: string; phone: string; goal: Goal | null; preferred_time: 'morning' | 'afternoon' | 'evening' | null; source: Source
  status: LeadStatus; trial_on: string | null; notes: string | null; member_id: string | null; last_contacted_at: string | null; created_at: string
}

export type ExpenseCategory = 'rent' | 'salaries' | 'equipment' | 'repairs' | 'utilities' | 'supplies' | 'marketing' | 'other'
export const EXPENSE_LABEL: Record<ExpenseCategory, string> = { rent: 'Rent', salaries: 'Salaries', equipment: 'Equipment', repairs: 'Repairs', utilities: 'Electricity & water', supplies: 'Supplies', marketing: 'Marketing', other: 'Other' }
export interface Expense { id: string; category: ExpenseCategory; description: string; amount: string | number; spent_on: string; status: 'recorded' | 'voided'; void_reason: string | null; recorded_by: string | null; created_at: string }

export interface Followup { id: number; kind: string; member_id: string | null; lead_id: string | null; sent_at: string; sent_by: string | null }

export interface Dashboard {
  today: string; members: number; paid: number; expiring_7d: number; expired_30d: number; never_paid: number; new_this_month: number; birthdays_today: number
  checkins_today: number; checkins_7d: number; by_day: { day: string; n: number }[]; leads_new: number; trials_upcoming: number
  money: { today: number; month: number; last_month: number; expenses_month: number; renewals_month: number } | null
}
export interface QueueMember { id: string; full_name: string; phone: string; expires_on: string | null; last_plan: string | null; joined_on?: string; days?: number; visits?: number }
export interface QueueLead { id: string; full_name: string; phone: string; goal?: Goal | null; preferred_time?: string | null; source?: Source; created_at?: string; trial_on?: string }
export interface FollowupQueue {
  today: string; expiring: QueueMember[]; expired: QueueMember[]; inactive: QueueMember[]; welcome: QueueMember[]; day7: QueueMember[]
  review: QueueMember[]; birthday: QueueMember[]; leads: QueueLead[]; trials: QueueLead[]
}
export interface Report {
  from: string; to: string; revenue: number; payments: number; expenses: number
  by_method: { method: PayMethod; amount: number; n: number }[]; by_plan: { plan: string; amount: number; n: number }[]
  by_category: { category: ExpenseCategory; amount: number }[]
  new_members: number; renewals: number; lapsed: number; active_now: number; checkins: number; unique_visitors: number
  by_weekday: { dow: number; n: number }[]; by_hour: { hour: number; n: number }[]; top_members: { id: string; name: string; visits: number }[]
  leads_new: number; leads_joined: number; by_source: { source: Source; n: number }[]
}
export interface MonthRow { month: string; revenue: number; expenses: number; new_members: number }
export interface AuditEvent { id: number; occurred_at: string; actor_name: string | null; actor_role: string; action: string; entity_type: string; entity_id: string | null; before_data: unknown; after_data: unknown; reason: string | null }
