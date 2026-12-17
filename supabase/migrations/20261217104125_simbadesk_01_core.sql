-- simbadesk_01_core
-- SimbaDesk 1/5: gyms (one row per customer gym), staff accounts, roles, audit history.
-- Every table has Row Level Security. Browsers only read (always limited to their own gym);
-- every change goes through a checked database function.

create extension if not exists pgcrypto;

create type public.app_role as enum ('owner', 'admin', 'trainer');

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin new.updated_at := now(); return new; end $$;

-- ------------------------------------------------------------ gyms (tenants)
create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  tagline text check (tagline is null or length(tagline) <= 120),
  brand_color text not null default '#111827' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  brand_color_2 text not null default '#F97316' check (brand_color_2 ~ '^#[0-9a-fA-F]{6}$'),
  city text check (city is null or length(city) <= 60),
  address text check (address is null or length(address) <= 200),
  phone text check (phone is null or length(phone) <= 30),          -- the gym's WhatsApp number
  email text check (email is null or length(email) <= 120),
  review_link text check (review_link is null or (length(review_link) <= 300 and review_link ~ '^https://')),
  opening_hours text check (opening_hours is null or length(opening_hours) <= 200),
  timezone text not null default 'Africa/Harare',
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  templates jsonb not null default '{}'::jsonb,                    -- the gym's own WhatsApp wording
  receipt_prefix text not null default 'R-' check (receipt_prefix ~ '^[A-Z0-9-]{1,8}$'),
  receipt_counter bigint not null default 0,
  member_counter integer not null default 0,
  plan text not null default 'starter' check (plan in ('starter', 'growth', 'pro')),
  status text not null default 'trial' check (status in ('trial', 'active', 'past_due', 'locked', 'suspended')),
  trial_ends_at timestamptz not null default now() + interval '14 days',
  paid_until timestamptz,
  past_due_since timestamptz,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.gyms enable row level security;
create trigger gyms_touch before update on public.gyms for each row execute function public.touch_updated_at();

-- the SimbaDesk team (not tied to one gym)
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;

-- every gym function runs as this role. It does NOT bypass row security, so a function can only touch the caller's gym.
do $$ begin create role app_definer nologin nobypassrls; exception when duplicate_object then null; end $$;
do $$ begin execute format('grant app_definer to %I', current_user); exception when others then null; end $$;
grant authenticated to app_definer;
grant usage on schema public to app_definer;

-- ------------------------------------------------------------ staff accounts (logins live in Supabase Auth only)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  gym_id uuid not null references public.gyms(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 2 and 80),
  role public.app_role not null,
  phone text check (phone is null or length(phone) <= 30),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_gym_idx on public.profiles (gym_id, role) where active;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- An account listed here has NO role until its password differs from the starter password it was given.
create table public.password_gate (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hash_at_issue text not null,
  created_at timestamptz not null default now()
);
alter table public.password_gate enable row level security;
revoke all on public.password_gate from public, anon, authenticated;

-- ------------------------------------------------------------ who is calling?
create or replace function public.current_gym_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() is not null
    then (select p.gym_id from public.profiles p where p.id = auth.uid())
    else nullif(current_setting('app.gym_id', true), '')::uuid end
$$;

create or replace function public.gym_of(p_user uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select gym_id from public.profiles where id = p_user
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public, pg_temp as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.active
    and not exists (select 1 from public.password_gate g join auth.users u on u.id = g.user_id
                    where g.user_id = p.id and u.encrypted_password is not distinct from g.hash_at_issue)
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.current_app_role() = 'owner', false)
$$;

-- owner or front-desk manager: money, plans, staff, settings
create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.current_app_role() in ('owner', 'admin'), false)
$$;

-- anyone working at the gym, trainers included
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.current_app_role() is not null
$$;

create or replace function public.must_change_password() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.password_gate g join auth.users u on u.id = g.user_id
                 where g.user_id = auth.uid() and u.encrypted_password is not distinct from g.hash_at_issue)
$$;

-- usernames are <name>@<gym-code>.simbadesk.local, so the same username can exist in two gyms
create or replace function public.account_setup_state() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'must_change', public.must_change_password(),
    'needs_username', coalesce((select u.email like '%.simbadesk.local' and split_part(u.email, '@', 1) in ('owner', 'admin', 'trainer', 'staff')
                                from auth.users u where u.id = auth.uid()), false),
    'username', (select split_part(u.email, '@', 1) from auth.users u where u.id = auth.uid() and u.email like '%.simbadesk.local'))
$$;

-- today's date where the gym is (Harare by default), not the server's
create or replace function public.gym_today() returns date
language sql stable security definer set search_path = public, pg_temp as $$
  select (now() at time zone coalesce((select g.timezone from public.gyms g where g.id = public.current_gym_id()), 'Africa/Harare'))::date
$$;

-- ------------------------------------------------------------ audit history (append-only)
create table public.audit_events (
  id bigint generated always as identity primary key,
  gym_id uuid references public.gyms(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text not null default 'system',
  actor_name text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  reason text
);
create index audit_gym_time_idx on public.audit_events (gym_id, occurred_at desc);
create index audit_entity_idx on public.audit_events (entity_type, entity_id, occurred_at desc);

-- records are never edited or deleted; the only exception is removing a whole gym on purpose (app.purge)
create or replace function public.forbid_mutation() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'DELETE' and current_setting('app.purge', true) = 'on' then return old; end if;
  raise exception 'append_only: % on % is not permitted', tg_op, tg_table_name using errcode = '42501';
end $$;
create trigger audit_events_append_only before update or delete on public.audit_events
  for each row execute function public.forbid_mutation();

create or replace function public.log_audit(p_action text, p_entity_type text, p_entity_id uuid,
  p_before jsonb, p_after jsonb, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.audit_events (gym_id, actor_id, actor_role, actor_name, action, entity_type, entity_id, before_data, after_data, reason)
  values (public.current_gym_id(), auth.uid(),
          coalesce(public.current_app_role()::text, case when public.is_platform_admin() then 'platform' when auth.uid() is null then 'public' else 'system' end),
          (select p.full_name from public.profiles p where p.id = auth.uid()),
          p_action, p_entity_type, p_entity_id, p_before, p_after, p_reason);
end $$;

-- ------------------------------------------------------------ rate limiting
create table public.rate_limit_hits (
  actor_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (actor_id, bucket, window_start)
);
alter table public.rate_limit_hits enable row level security;   -- no policies for people: only functions use it

create or replace function public.enforce_rate_limit(p_bucket text, p_max integer, p_window_seconds integer default 60)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_start timestamptz; v_hits integer;
begin
  if auth.uid() is null then return; end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limit_hits (actor_id, bucket, window_start) values (auth.uid(), p_bucket, v_start)
  on conflict (actor_id, bucket, window_start) do update set hits = public.rate_limit_hits.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then raise exception 'rate_limited' using errcode = 'P0001'; end if;
end $$;

-- ------------------------------------------------------------ row security for the tables above
create policy gyms_read on public.gyms for select to authenticated
  using (id = (select public.current_gym_id()) or (select public.is_platform_admin()));
create policy gyms_definer_read on public.gyms for select to app_definer using (true);
create policy gyms_definer_update on public.gyms for update to app_definer
  using (id = (select public.current_gym_id())) with check (id = (select public.current_gym_id()));

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = auth.uid());

alter table public.profiles enable row level security;
create policy tenant_isolation on public.profiles as restrictive for all to authenticated, app_definer
  using (gym_id = (select public.current_gym_id())) with check (gym_id = (select public.current_gym_id()));
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or (select public.current_app_role()) is not null);
create policy definer_all on public.profiles for all to app_definer using (true) with check (true);

alter table public.audit_events enable row level security;
create policy tenant_isolation on public.audit_events as restrictive for all to authenticated, app_definer
  using (gym_id = (select public.current_gym_id())) with check (gym_id = (select public.current_gym_id()));
create policy audit_read on public.audit_events for select to authenticated using ((select public.is_manager()));
create policy definer_all on public.audit_events for all to app_definer using (true) with check (true);

create policy definer_all on public.rate_limit_hits for all to app_definer using (true) with check (true);
