-- simbadesk_02_gym_tables
-- SimbaDesk 2/5: the gym's own records. Members, membership plans, payments, check-ins, trial leads,
-- WhatsApp follow-ups and expenses. Every row carries gym_id and can only be seen inside its gym.

-- ------------------------------------------------------------ membership plans (what the gym sells)
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 60),
  duration_value integer not null check (duration_value between 1 and 366),
  duration_unit text not null check (duration_unit in ('day', 'week', 'month', 'year')),
  price numeric(10,2) not null check (price >= 0 and price <= 100000),
  description text check (description is null or length(description) <= 200),
  active boolean not null default true,
  public boolean not null default true,      -- shown on the gym's join page
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index membership_plans_name_uq on public.membership_plans (gym_id, lower(btrim(name)));
create trigger membership_plans_touch before update on public.membership_plans for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------ members
create table public.members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_no integer not null,
  full_name text not null check (length(btrim(full_name)) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  phone_key text generated always as (right(regexp_replace(phone, '\D', '', 'g'), 9)) stored,  -- last 9 digits: 0771.. and +263 771.. match
  gender text check (gender in ('male', 'female')),
  birthday date,
  goal text check (goal in ('lose_weight', 'build_muscle', 'get_fitter', 'other')),
  emergency_name text check (emergency_name is null or length(emergency_name) <= 80),
  emergency_phone text check (emergency_phone is null or length(emergency_phone) <= 30),
  notes text check (notes is null or length(notes) <= 500),
  source text not null default 'walk_in' check (source in ('walk_in', 'whatsapp', 'instagram', 'facebook', 'tiktok', 'referral', 'join_link', 'other')),
  referred_by uuid references public.members(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'archived')),
  joined_on date not null,
  expires_on date,             -- last day of the latest paid period (kept up to date by the payment functions)
  last_plan text,
  last_checkin_at timestamptz,
  visits integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gym_id, member_no)
);
create index members_gym_status_idx on public.members (gym_id, status, expires_on);
create index members_phone_idx on public.members (gym_id, phone_key);
create index members_name_idx on public.members (gym_id, lower(full_name));
create trigger members_touch before update on public.members for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------ payments (each one pays for a period)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  receipt_no text not null,
  member_id uuid not null references public.members(id) on delete cascade,
  plan_id uuid references public.membership_plans(id) on delete set null,
  plan_name text not null,
  amount numeric(10,2) not null check (amount >= 0 and amount <= 100000),
  method text not null check (method in ('cash', 'ecocash', 'onemoney', 'innbucks', 'bank', 'card', 'other')),
  reference text check (reference is null or length(reference) <= 60),
  starts_on date not null,
  ends_on date not null,
  paid_on date not null,
  note text check (note is null or length(note) <= 300),
  status text not null default 'recorded' check (status in ('recorded', 'voided')),
  void_reason text,
  voided_by uuid,
  voided_at timestamptz,
  idempotency_key uuid not null,
  recorded_by uuid,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (gym_id, receipt_no),
  unique (gym_id, idempotency_key)
);
create index payments_member_idx on public.payments (member_id, ends_on desc);
create index payments_gym_paid_idx on public.payments (gym_id, paid_on desc);

-- ------------------------------------------------------------ check-ins
create table public.checkins (
  id bigint generated always as identity primary key,
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  local_date date not null,
  method text not null default 'desk' check (method in ('desk', 'kiosk')),
  unpaid boolean not null default false,     -- let in without a valid membership
  by_user uuid
);
create index checkins_gym_time_idx on public.checkins (gym_id, checked_in_at desc);
create index checkins_member_idx on public.checkins (member_id, checked_in_at desc);

-- ------------------------------------------------------------ leads (people interested in a free trial)
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  goal text check (goal in ('lose_weight', 'build_muscle', 'get_fitter', 'other')),
  preferred_time text check (preferred_time in ('morning', 'afternoon', 'evening')),
  source text not null default 'join_link' check (source in ('walk_in', 'whatsapp', 'instagram', 'facebook', 'tiktok', 'referral', 'join_link', 'other')),
  status text not null default 'new' check (status in ('new', 'contacted', 'trial_booked', 'trial_done', 'joined', 'lost')),
  trial_on date,
  notes text check (notes is null or length(notes) <= 500),
  member_id uuid references public.members(id) on delete set null,
  created_by uuid,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_gym_status_idx on public.leads (gym_id, status, created_at desc);
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------ WhatsApp follow-ups sent from the app
create table public.followups (
  id bigint generated always as identity primary key,
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  kind text not null check (kind in ('expiring', 'expired', 'inactive', 'welcome', 'day7', 'review', 'lead', 'trial', 'receipt', 'birthday', 'custom')),
  member_id uuid references public.members(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  sent_by uuid,
  sent_at timestamptz not null default now(),
  check (member_id is not null or lead_id is not null)
);
create index followups_member_idx on public.followups (member_id, kind, sent_at desc);
create index followups_lead_idx on public.followups (lead_id, kind, sent_at desc);

-- ------------------------------------------------------------ expenses
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  category text not null check (category in ('rent', 'salaries', 'equipment', 'repairs', 'utilities', 'supplies', 'marketing', 'other')),
  description text not null check (length(btrim(description)) between 2 and 200),
  amount numeric(10,2) not null check (amount > 0 and amount <= 1000000),
  spent_on date not null,
  status text not null default 'recorded' check (status in ('recorded', 'voided')),
  void_reason text,
  voided_by uuid,
  voided_at timestamptz,
  idempotency_key uuid not null,
  recorded_by uuid,
  created_at timestamptz not null default now(),
  unique (gym_id, idempotency_key)
);
create index expenses_gym_idx on public.expenses (gym_id, spent_on desc);

-- money records are never hard-deleted (they are voided with a reason)
create trigger payments_no_delete before delete on public.payments for each row execute function public.forbid_mutation();
create trigger expenses_no_delete before delete on public.expenses for each row execute function public.forbid_mutation();
create trigger checkins_no_change before update or delete on public.checkins for each row execute function public.forbid_mutation();

-- ------------------------------------------------------------ row security: one gym never sees another
do $$
declare t text;
begin
  foreach t in array array['membership_plans', 'members', 'payments', 'checkins', 'leads', 'followups', 'expenses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy tenant_isolation on public.%I as restrictive for all to authenticated, app_definer
                     using (gym_id = (select public.current_gym_id())) with check (gym_id = (select public.current_gym_id()))$p$, t);
    execute format('create policy definer_all on public.%I for all to app_definer using (true) with check (true)', t);
  end loop;
end $$;

-- who may READ what (all changes go through functions)
create policy staff_read on public.membership_plans for select to authenticated using ((select public.is_staff()));
create policy staff_read on public.members for select to authenticated using ((select public.is_staff()));
create policy staff_read on public.checkins for select to authenticated using ((select public.is_staff()));
create policy staff_read on public.leads for select to authenticated using ((select public.is_staff()));
create policy staff_read on public.followups for select to authenticated using ((select public.is_staff()));
-- money: owner and front-desk managers only (trainers see membership status, not amounts)
create policy manager_read on public.payments for select to authenticated using ((select public.is_manager()));
create policy manager_read on public.expenses for select to authenticated using ((select public.is_manager()));
