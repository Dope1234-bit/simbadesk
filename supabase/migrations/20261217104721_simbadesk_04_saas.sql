-- simbadesk_04_saas
-- SimbaDesk 4/5: gyms sign themselves up (14-day trial), pay SimbaDesk by EcoCash, and the SimbaDesk team
-- approves payments and looks after gyms. Life of a gym: trial -> active -> past_due (7 days grace) -> locked (read-only).

-- ------------------------------------------------------------ sign-up
create or replace function public._reserved_code(p_slug text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select lower(p_slug) = any (array['admin', 'api', 'app', 'www', 'simbadesk', 'simba', 'support', 'help', 'login', 'signup', 'pricing', 'join',
    'billing', 'platform', 'system', 'test', 'demo', 'root', 'mail', 'status', 'docs', 'blog', 'kiosk', 'welcome'])
$$;

create or replace function public.gym_code_available(p_slug text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(btrim(coalesce(p_slug, ''))) ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
     and not public._reserved_code(btrim(p_slug))
     and not exists (select 1 from public.gyms where slug = lower(btrim(p_slug)))
$$;

-- called only by the signup-gym edge function (service role) after it has made the person's login
create or replace function public.signup_gym(p_owner uuid, p_gym_name text, p_slug text, p_owner_name text,
  p_phone text default null, p_city text default null, p_role text default 'owner')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid; v_role public.app_role;
begin
  if coalesce(p_role, 'owner') not in ('owner', 'admin') then raise exception 'invalid_role' using errcode = '22023'; end if;
  v_role := coalesce(p_role, 'owner')::public.app_role;
  if length(btrim(coalesce(p_gym_name, ''))) < 2 then raise exception 'invalid_gym_name' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_owner_name, ''))) < 2 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if not public.gym_code_available(p_slug) then raise exception 'code_taken' using errcode = '23505'; end if;
  if exists (select 1 from public.profiles where id = p_owner) then raise exception 'already_member' using errcode = '23505'; end if;
  insert into public.gyms (name, slug, phone, city) values (btrim(p_gym_name), lower(btrim(p_slug)), nullif(btrim(p_phone), ''), nullif(btrim(p_city), ''))
  returning id into v_gym;
  perform set_config('app.gym_id', v_gym::text, true);
  insert into public.profiles (id, gym_id, full_name, role, active, phone)
    values (p_owner, v_gym, btrim(p_owner_name), v_role, true, nullif(btrim(p_phone), ''));
  insert into public.audit_events (gym_id, actor_id, actor_role, actor_name, action, entity_type, entity_id, after_data)
    values (v_gym, p_owner, v_role::text, btrim(p_owner_name), 'gym.signup', 'gyms', v_gym,
            jsonb_build_object('name', btrim(p_gym_name), 'code', lower(btrim(p_slug)), 'status', 'trial', 'signed_up_as', v_role));
  return v_gym;
end $$;

-- sign-in page and join page: a gym's name and colours from its code (nothing private)
create or replace function public.gym_brand(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('name', g.name, 'tagline', g.tagline, 'brand_color', g.brand_color, 'brand_color_2', g.brand_color_2)
  from public.gyms g where g.slug = lower(btrim(coalesce(p_slug, ''))) and g.status <> 'suspended'
$$;

-- the public join page: what the gym shows to anyone (name, contact, public plans and prices)
create or replace function public.gym_public(p_slug text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('name', g.name, 'tagline', g.tagline, 'brand_color', g.brand_color, 'brand_color_2', g.brand_color_2,
    'city', g.city, 'address', g.address, 'opening_hours', g.opening_hours, 'phone', g.phone, 'currency', g.currency,
    'accepting', g.status not in ('locked', 'suspended'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('name', pl.name, 'duration_value', pl.duration_value, 'duration_unit', pl.duration_unit,
                                                            'price', pl.price, 'description', pl.description) order by pl.sort, pl.price)
                        from public.membership_plans pl where pl.gym_id = g.id and pl.active and pl.public), '[]'::jsonb))
  from public.gyms g where g.slug = lower(btrim(coalesce(p_slug, ''))) and g.status <> 'suspended'
$$;

-- ------------------------------------------------------------ staff logins (made by the create-staff edge function)
create or replace function public.provision_staff(p_user uuid, p_full_name text, p_created_by uuid, p_role text default 'trainer')
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := public.gym_of(p_created_by); v_by public.app_role; v_name text;
begin
  if v_gym is null then raise exception 'gym_required' using errcode = '42501'; end if;
  perform set_config('app.gym_id', v_gym::text, true);
  select role into v_by from public.profiles where id = p_created_by and active;
  if coalesce(p_role, 'trainer') not in ('trainer', 'admin', 'owner') then raise exception 'invalid_role' using errcode = '22023'; end if;
  if v_by is null or v_by not in ('owner', 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  -- a front-desk manager may add the owner only while the gym has none
  if p_role = 'owner' and v_by <> 'owner' and exists (select 1 from public.profiles where gym_id = v_gym and role = 'owner' and active) then
    raise exception 'owner_exists' using errcode = '42501';
  end if;
  v_name := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  if length(v_name) < 2 then raise exception 'invalid_name' using errcode = '22023'; end if;
  insert into public.profiles (id, gym_id, full_name, role, active) values (p_user, v_gym, v_name, coalesce(p_role, 'trainer')::public.app_role, true);
  insert into public.password_gate (user_id, hash_at_issue) select id, encrypted_password from auth.users where id = p_user;
  insert into public.audit_events (gym_id, actor_id, actor_role, actor_name, action, entity_type, entity_id, after_data)
    values (v_gym, p_created_by, v_by::text, (select full_name from public.profiles where id = p_created_by), 'staff.create_' || coalesce(p_role, 'trainer'),
            'profiles', p_user, jsonb_build_object('full_name', v_name, 'role', coalesce(p_role, 'trainer')));
end $$;

-- a new starter password for a staff login (the holder must choose their own at the next sign-in)
create or replace function public.regate_account(p_user uuid, p_by uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role public.app_role; v_name text; v_gym uuid := public.gym_of(p_by); v_by public.app_role;
begin
  if v_gym is null then raise exception 'gym_required' using errcode = '42501'; end if;
  select role into v_by from public.profiles where id = p_by and active;
  if v_by is null or v_by not in ('owner', 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select role, full_name into v_role, v_name from public.profiles where id = p_user and gym_id = v_gym;
  if not found or p_user = p_by or (v_role = 'owner' and v_by <> 'owner') then raise exception 'not_resettable' using errcode = '42501'; end if;
  insert into public.password_gate (user_id, hash_at_issue) select id, encrypted_password from auth.users where id = p_user
    on conflict (user_id) do update set hash_at_issue = excluded.hash_at_issue, created_at = now();
  insert into public.audit_events (gym_id, actor_id, actor_role, actor_name, action, entity_type, entity_id, after_data)
    values (v_gym, p_by, v_by::text, (select full_name from public.profiles where id = p_by), 'account.password_reset', 'profiles', p_user,
            jsonb_build_object('full_name', v_name, 'role', v_role::text));
  return v_name;
end $$;

create or replace function public.finish_first_login(p_user uuid, p_full_name text, p_username text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old text; v_role text; v_gym uuid;
begin
  select full_name, role::text, gym_id into v_old, v_role, v_gym from public.profiles where id = p_user;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  update public.profiles set full_name = btrim(p_full_name) where id = p_user;
  insert into public.audit_events (gym_id, actor_id, actor_role, actor_name, action, entity_type, entity_id, before_data, after_data)
    values (v_gym, p_user, v_role, btrim(p_full_name), 'account.first_login_setup', 'profiles', p_user,
            jsonb_build_object('full_name', v_old), jsonb_build_object('full_name', btrim(p_full_name), 'username', p_username));
end $$;

-- ------------------------------------------------------------ SimbaDesk plans and EcoCash billing
create table public.saas_plans (
  code text primary key check (code in ('starter', 'growth', 'pro')),
  name text not null,
  price_usd numeric(10,2) not null check (price_usd > 0),
  max_members integer,       -- null = unlimited
  max_staff integer,         -- logins, the owner included; null = unlimited
  sort integer not null
);
insert into public.saas_plans (code, name, price_usd, max_members, max_staff, sort) values
  ('starter', 'Starter', 15, 200, 3, 1),
  ('growth', 'Growth', 25, 600, 6, 2),
  ('pro', 'Pro', 40, null, null, 3);
alter table public.saas_plans enable row level security;
create policy saas_plans_read on public.saas_plans for select to anon, authenticated, app_definer using (true);

-- months paid at once: 1, 3 or 12 (12 months = 10 x the monthly price)
create or replace function public.plan_amount(p_plan text, p_months integer) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select round(p.price_usd * case p_months when 1 then 1 when 3 then 3 when 12 then 10 end, 2)
  from public.saas_plans p where p.code = p_plan and p_months in (1, 3, 12)
$$;

create table public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  reference text not null unique,
  plan text not null references public.saas_plans(code),
  months integer not null check (months in (1, 3, 12)),
  amount numeric(10,2) not null check (amount > 0),
  currency char(3) not null default 'USD',
  method text not null default 'ecocash_direct' check (method in ('ecocash_direct', 'grant')),
  phone text,
  ecocash_ref text,
  status text not null default 'review' check (status in ('review', 'paid', 'failed')),
  review_note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  period_start timestamptz,
  period_end timestamptz
);
create index billing_payments_gym_idx on public.billing_payments (gym_id, created_at desc);
create unique index billing_payments_ecocash_ref_uq on public.billing_payments (upper(ecocash_ref)) where ecocash_ref is not null and status <> 'failed';
alter table public.billing_payments enable row level security;
create policy billing_read on public.billing_payments for select to authenticated
  using ((gym_id = (select public.current_gym_id()) and (select public.is_manager())) or (select public.is_platform_admin()));
create policy definer_all on public.billing_payments for all to app_definer using (gym_id = (select public.current_gym_id())) with check (gym_id = (select public.current_gym_id()));

-- the owner (or front-desk manager) reports an EcoCash payment they sent to SimbaDesk
create or replace function public.billing_submit_ecocash(p_plan text, p_months integer, p_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := public.current_gym_id(); v_amount numeric; v_ref text := upper(regexp_replace(coalesce(p_ref, ''), '\s', '', 'g')); v_row public.billing_payments;
begin
  if not public.is_manager() or v_gym is null then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('billing_submit', 10, 3600);
  v_amount := public.plan_amount(p_plan, p_months);
  if v_amount is null then raise exception 'invalid_plan' using errcode = '22023'; end if;
  if v_ref !~ '^[A-Z0-9.]{6,40}$' then raise exception 'invalid_reference' using errcode = '22023'; end if;
  if coalesce(regexp_replace(p_phone, '\D', '', 'g'), '') !~ '^(263|0)7[1-8][0-9]{7}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if exists (select 1 from public.billing_payments where upper(ecocash_ref) = v_ref and status <> 'failed') then
    raise exception 'reference_used' using errcode = '23505';
  end if;
  insert into public.billing_payments (gym_id, reference, plan, months, amount, method, phone, status, ecocash_ref, created_by)
  values (v_gym, 'SD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)), p_plan, p_months, v_amount, 'ecocash_direct',
          regexp_replace(p_phone, '\D', '', 'g'), 'review', v_ref, auth.uid())
  returning * into v_row;
  perform public.log_audit('billing.submitted', 'billing_payments', v_row.id, null,
    jsonb_build_object('plan', p_plan, 'months', p_months, 'amount', v_amount, 'ecocash_ref', v_ref), null);
  return jsonb_build_object('reference', v_row.reference, 'amount', v_row.amount, 'status', v_row.status);
end $$;

-- money confirmed: the gym is paid up. Safe to call twice: a payment only counts once.
create or replace function public.billing_settle(p_payment uuid, p_by uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.billing_payments; g public.gyms; v_start timestamptz; v_end timestamptz;
begin
  select * into p from public.billing_payments where id = p_payment for update;
  if not found then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if p.status = 'paid' then return 'paid'; end if;
  select * into g from public.gyms where id = p.gym_id for update;
  v_start := greatest(now(), coalesce(g.paid_until, now()));
  v_end := v_start + make_interval(months => p.months);
  update public.billing_payments set status = 'paid', paid_at = now(), period_start = v_start, period_end = v_end where id = p.id;
  update public.gyms set plan = p.plan, paid_until = v_end, past_due_since = null,
    status = case when status = 'suspended' then status else 'active' end where id = p.gym_id;
  insert into public.audit_events (gym_id, actor_id, actor_role, action, entity_type, entity_id, before_data, after_data)
    values (p.gym_id, p_by, 'platform', 'billing.paid', 'billing_payments', p.id,
            jsonb_build_object('status', g.status, 'paid_until', g.paid_until),
            jsonb_build_object('plan', p.plan, 'months', p.months, 'amount', p.amount, 'paid_until', v_end));
  return 'paid';
end $$;

create or replace function public.platform_pending_payments() returns table (
  id uuid, gym_name text, gym_slug text, plan text, months integer, amount numeric, phone text, ecocash_ref text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select b.id, g.name, g.slug, b.plan, b.months, b.amount, b.phone, b.ecocash_ref, b.created_at
    from public.billing_payments b join public.gyms g on g.id = b.gym_id where b.status = 'review' order by b.created_at;
end $$;

-- the SimbaDesk team approves (money found on the EcoCash statement) or rejects (not found / wrong amount)
create or replace function public.platform_review_payment(p_payment uuid, p_approve boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.billing_payments;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into p from public.billing_payments where id = p_payment for update;
  if not found or p.status <> 'review' then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if p_approve then
    update public.billing_payments set review_note = nullif(btrim(coalesce(p_note, '')), '') where id = p.id;
    return public.billing_settle(p.id, auth.uid());
  end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  update public.billing_payments set status = 'failed', review_note = btrim(p_note) where id = p.id;
  insert into public.audit_events (gym_id, actor_id, actor_role, action, entity_type, entity_id, after_data, reason)
    values (p.gym_id, auth.uid(), 'platform', 'billing.rejected', 'billing_payments', p.id, jsonb_build_object('ecocash_ref', p.ecocash_ref), btrim(p_note));
  return 'failed';
end $$;

-- daily: trial or paid time over -> past due (still fully usable for 7 days) -> read-only
create or replace function public.billing_tick(p_grace_days integer default 7) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_due integer; v_locked integer;
begin
  update public.gyms set status = 'past_due', past_due_since = coalesce(past_due_since, now())
   where (status = 'trial' and trial_ends_at <= now()) or (status = 'active' and paid_until is not null and paid_until <= now());
  get diagnostics v_due = row_count;
  update public.gyms set status = 'locked' where status = 'past_due' and past_due_since <= now() - make_interval(days => p_grace_days);
  get diagnostics v_locked = row_count;
  return jsonb_build_object('past_due', v_due, 'locked', v_locked);
end $$;

-- ------------------------------------------------------------ read-only when unpaid (nothing is deleted)
create or replace function public.enforce_gym_writable() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := case when tg_op = 'DELETE' then old.gym_id else new.gym_id end; v_status text;
begin
  if current_setting('app.purge', true) = 'on' then return case when tg_op = 'DELETE' then old else new end; end if;
  select status into v_status from public.gyms where id = v_gym;
  if v_status in ('locked', 'suspended') then
    raise exception 'gym_locked' using errcode = '42501', hint = 'The SimbaDesk subscription is unpaid. Nothing is deleted; pay to continue.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $$
declare t text;
begin
  foreach t in array array['membership_plans', 'members', 'payments', 'checkins', 'leads', 'followups', 'expenses'] loop
    execute format('create trigger zz_gym_writable before insert or update or delete on public.%I for each row execute function public.enforce_gym_writable()', t);
  end loop;
end $$;

-- ------------------------------------------------------------ plan limits (members on file, staff logins)
create or replace function public.gym_limits() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'plan', g.plan, 'status', g.status, 'trial_ends_at', g.trial_ends_at, 'paid_until', g.paid_until, 'past_due_since', g.past_due_since,
    -- during the trial a gym gets Growth limits so it can try properly
    'max_members', (select max_members from public.saas_plans where code = case when g.status = 'trial' then 'growth' else g.plan end),
    'max_staff', (select max_staff from public.saas_plans where code = case when g.status = 'trial' then 'growth' else g.plan end),
    'members', (select count(*) from public.members m where m.gym_id = g.id and m.status = 'active'),
    'staff', (select count(*) from public.profiles p where p.gym_id = g.id and p.active))
  from public.gyms g where g.id = public.current_gym_id()
$$;

create or replace function public.enforce_plan_limits() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_plan text; v_max integer; v_n integer;
begin
  select case when status = 'trial' then 'growth' else plan end into v_plan from public.gyms where id = new.gym_id;
  if tg_table_name = 'members' then
    if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return new; end if;
    select max_members into v_max from public.saas_plans where code = v_plan;
    select count(*) into v_n from public.members where gym_id = new.gym_id and status = 'active' and id <> new.id;
    if v_max is not null and v_n >= v_max then raise exception 'plan_limit_members' using errcode = 'P0001', hint = v_max::text; end if;
  else
    if not new.active or (tg_op = 'UPDATE' and old.active) then return new; end if;
    select max_staff into v_max from public.saas_plans where code = v_plan;
    select count(*) into v_n from public.profiles where gym_id = new.gym_id and active and id <> new.id;
    if v_max is not null and v_n >= v_max then raise exception 'plan_limit_staff' using errcode = 'P0001', hint = v_max::text; end if;
  end if;
  return new;
end $$;
create trigger plan_limit before insert or update of status on public.members for each row execute function public.enforce_plan_limits();
create trigger plan_limit before insert or update of active on public.profiles for each row execute function public.enforce_plan_limits();

-- ------------------------------------------------------------ the SimbaDesk team's view (numbers only: never a member's name or a payment)
create or replace function public.platform_gyms() returns table (
  id uuid, name text, slug text, city text, phone text, plan text, status text, trial_ends_at timestamptz, paid_until timestamptz,
  created_at timestamptz, onboarded boolean, owner_name text, staff integer, members integer, paid_members integer, checkins_30d integer,
  last_activity timestamptz, paid_total numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select g.id, g.name, g.slug, g.city, g.phone, g.plan, g.status, g.trial_ends_at, g.paid_until, g.created_at, g.onboarded_at is not null,
    (select p.full_name from public.profiles p where p.gym_id = g.id and p.role = 'owner' order by p.created_at limit 1),
    (select count(*)::int from public.profiles p where p.gym_id = g.id and p.active),
    (select count(*)::int from public.members m where m.gym_id = g.id and m.status = 'active'),
    (select count(*)::int from public.members m where m.gym_id = g.id and m.status = 'active' and m.expires_on >= (now() at time zone g.timezone)::date),
    (select count(*)::int from public.checkins c where c.gym_id = g.id and c.checked_in_at > now() - interval '30 days'),
    (select max(a.occurred_at) from public.audit_events a where a.gym_id = g.id),
    (select coalesce(sum(b.amount), 0) from public.billing_payments b where b.gym_id = g.id and b.status = 'paid')
  from public.gyms g order by g.created_at desc;
end $$;

create or replace function public.platform_summary() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_build_object(
    'gyms', count(*),
    'trial', count(*) filter (where g.status = 'trial'),
    'active', count(*) filter (where g.status = 'active'),
    'past_due', count(*) filter (where g.status = 'past_due'),
    'locked', count(*) filter (where g.status = 'locked'),
    'suspended', count(*) filter (where g.status = 'suspended'),
    'mrr_usd', coalesce(sum(p.price_usd) filter (where g.status = 'active'), 0),
    'paid_30d_usd', (select coalesce(sum(amount), 0) from public.billing_payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'pending', (select count(*) from public.billing_payments where status = 'review'),
    'signups_30d', count(*) filter (where g.created_at > now() - interval '30 days'))
  from public.gyms g join public.saas_plans p on p.code = g.plan);
end $$;

-- support actions, each written to the gym's audit history with a reason
create or replace function public.platform_update_gym(p_gym uuid, p_action text, p_reason text, p_days integer default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.gyms; v_after public.gyms;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  select * into g from public.gyms where id = p_gym for update;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  if p_action = 'suspend' then
    update public.gyms set status = 'suspended' where id = p_gym;
  elsif p_action = 'unsuspend' then
    update public.gyms set status = case when paid_until > now() then 'active' when trial_ends_at > now() then 'trial' else 'past_due' end,
      past_due_since = case when paid_until > now() or trial_ends_at > now() then null else coalesce(past_due_since, now()) end
    where id = p_gym;
  elsif p_action = 'extend_trial' then
    if p_days is null or p_days not between 1 and 60 then raise exception 'invalid_days' using errcode = '22023'; end if;
    update public.gyms set trial_ends_at = greatest(trial_ends_at, now()) + make_interval(days => p_days),
      status = case when status in ('trial', 'past_due', 'locked') and paid_until is null then 'trial' else status end,
      past_due_since = case when paid_until is null then null else past_due_since end
    where id = p_gym;
  elsif p_action = 'grant_days' then   -- paid some other way (cash, bank)
    if p_days is null or p_days not between 1 and 400 then raise exception 'invalid_days' using errcode = '22023'; end if;
    update public.gyms set paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(days => p_days),
      status = case when status = 'suspended' then status else 'active' end, past_due_since = null
    where id = p_gym;
  else
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  select * into v_after from public.gyms where id = p_gym;
  insert into public.audit_events (gym_id, actor_id, actor_role, action, entity_type, entity_id, before_data, after_data, reason)
    values (p_gym, auth.uid(), 'platform', 'platform.' || p_action, 'gyms', p_gym,
            jsonb_build_object('status', g.status, 'trial_ends_at', g.trial_ends_at, 'paid_until', g.paid_until),
            jsonb_build_object('status', v_after.status, 'trial_ends_at', v_after.trial_ends_at, 'paid_until', v_after.paid_until), btrim(p_reason));
  return to_jsonb(v_after) - 'receipt_counter' - 'member_counter' - 'templates';
end $$;

-- who can sign in to a gym as owner / manager (names and usernames only), for password help
create or replace function public.platform_gym_staff(p_gym uuid)
returns table (id uuid, full_name text, role text, username text, active boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select p.id, p.full_name, p.role::text, split_part(u.email, '@', 1), p.active
    from public.profiles p join auth.users u on u.id = p.id
    where p.gym_id = p_gym and p.role in ('owner', 'admin') order by p.role, p.full_name;
end $$;

-- called only by the platform-reset edge function, after it has set a starter password
create or replace function public.platform_regate(p_user uuid, p_by uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role public.app_role; v_name text; v_gym uuid; v_slug text;
begin
  if not exists (select 1 from public.platform_admins where user_id = p_by) then raise exception 'forbidden' using errcode = '42501'; end if;
  select role, full_name, gym_id into v_role, v_name, v_gym from public.profiles where id = p_user;
  if not found or v_role not in ('owner', 'admin') then raise exception 'not_resettable' using errcode = '42501'; end if;
  select slug into v_slug from public.gyms where id = v_gym;
  insert into public.password_gate (user_id, hash_at_issue) select id, encrypted_password from auth.users where id = p_user
    on conflict (user_id) do update set hash_at_issue = excluded.hash_at_issue, created_at = now();
  insert into public.audit_events (gym_id, actor_id, actor_role, action, entity_type, entity_id, after_data, reason)
    values (v_gym, p_by, 'platform', 'account.password_reset_by_platform', 'profiles', p_user,
            jsonb_build_object('full_name', v_name, 'role', v_role::text), 'Identity confirmed by the SimbaDesk team');
  return jsonb_build_object('full_name', v_name, 'role', v_role::text, 'code', v_slug);
end $$;

-- one-time link that lets the SimbaDesk owner create their own platform account (only the token's hash is kept)
create table public.platform_setup (
  token_hash text primary key,
  email text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.platform_setup enable row level security;
revoke all on public.platform_setup from public, anon, authenticated;
