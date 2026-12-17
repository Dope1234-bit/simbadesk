-- simbadesk_03_gym_functions
-- SimbaDesk 3/5: everything the front desk does. Each function checks the caller's role and runs as app_definer,
-- so row security keeps it inside the caller's gym.

-- last day of a period: 1 month from 17 Dec runs to 16 Jan; a day pass bought today ends today
create or replace function public.plan_end(p_start date, p_value integer, p_unit text) returns date
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select (p_start + case p_unit when 'day' then make_interval(days => p_value) when 'week' then make_interval(weeks => p_value)
                                when 'month' then make_interval(months => p_value) when 'year' then make_interval(years => p_value) end)::date - 1
$$;

create or replace function public._next_member_no() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v integer;
begin
  update public.gyms set member_counter = member_counter + 1 where id = public.current_gym_id() returning member_counter into v;
  if v is null then raise exception 'gym_required' using errcode = '42501'; end if;
  return v;
end $$;

create or replace function public._next_receipt_no() returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v text;
begin
  update public.gyms set receipt_counter = receipt_counter + 1 where id = public.current_gym_id()
  returning receipt_prefix || lpad(receipt_counter::text, 6, '0') into v;
  if v is null then raise exception 'gym_required' using errcode = '42501'; end if;
  return v;
end $$;

-- membership end date and latest plan always follow the payments that are not voided
create or replace function public._refresh_member(p_member uuid) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  update public.members m set
    expires_on = (select max(p.ends_on) from public.payments p where p.member_id = m.id and p.status = 'recorded'),
    last_plan = (select p.plan_name from public.payments p where p.member_id = m.id and p.status = 'recorded' order by p.ends_on desc, p.created_at desc limit 1)
  where m.id = p_member
$$;

-- ------------------------------------------------------------ payments
create or replace function public.record_payment(p_member uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_gym uuid := public.current_gym_id(); v_today date := public.gym_today();
  m public.members; pl public.membership_plans; v_row public.payments;
  v_key uuid := coalesce(nullif(p->>'key', '')::uuid, gen_random_uuid());
  v_plan_name text; v_value integer; v_unit text; v_amount numeric; v_start date; v_end date; v_paid date;
begin
  if not public.is_manager() or v_gym is null then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('record_payment', 60, 60);
  -- the same tap sent twice (weak network) makes one payment
  select * into v_row from public.payments where idempotency_key = v_key;
  if found then return to_jsonb(v_row); end if;
  select * into m from public.members where id = p_member for update;
  if not found then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  if m.status <> 'active' then raise exception 'member_archived' using errcode = 'P0001'; end if;
  if nullif(p->>'plan_id', '') is not null then
    select * into pl from public.membership_plans where id = (p->>'plan_id')::uuid;
    if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
    v_plan_name := pl.name; v_value := pl.duration_value; v_unit := pl.duration_unit;
    v_amount := coalesce(nullif(p->>'amount', '')::numeric, pl.price);
  else
    -- a one-off period (a promotion, a custom deal): the desk types the length and the price
    v_plan_name := coalesce(nullif(btrim(p->>'plan_name'), ''), 'Custom');
    v_value := nullif(p->>'duration_value', '')::integer;
    v_unit := p->>'duration_unit';
    v_amount := nullif(p->>'amount', '')::numeric;
    if v_value is null or v_value not between 1 and 366 or coalesce(v_unit, '') not in ('day', 'week', 'month', 'year') then
      raise exception 'invalid_period' using errcode = '22023';
    end if;
  end if;
  if v_amount is null or v_amount < 0 or v_amount > 100000 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if coalesce(p->>'method', '') not in ('cash', 'ecocash', 'onemoney', 'innbucks', 'bank', 'card', 'other') then
    raise exception 'invalid_method' using errcode = '22023';
  end if;
  v_paid := coalesce(nullif(p->>'paid_on', '')::date, v_today);
  if v_paid > v_today or v_paid < v_today - 366 then raise exception 'invalid_date' using errcode = '22023'; end if;
  -- a renewal carries on from the current end date; a new or lapsed member starts today (or on the day the desk picks)
  v_start := coalesce(nullif(p->>'starts_on', '')::date,
                      case when m.expires_on is not null and m.expires_on >= v_today then m.expires_on + 1 else v_today end);
  if v_start < v_today - 366 or v_start > v_today + 366 then raise exception 'invalid_date' using errcode = '22023'; end if;
  v_end := public.plan_end(v_start, v_value, v_unit);
  insert into public.payments (gym_id, receipt_no, member_id, plan_id, plan_name, amount, method, reference, starts_on, ends_on, paid_on, note, idempotency_key, recorded_by)
  values (v_gym, public._next_receipt_no(), m.id, pl.id, v_plan_name, round(v_amount, 2), p->>'method', nullif(btrim(p->>'reference'), ''),
          v_start, v_end, v_paid, nullif(btrim(p->>'note'), ''), v_key, auth.uid())
  returning * into v_row;
  perform public._refresh_member(m.id);
  perform public.log_audit('payment.record', 'payments', v_row.id, null,
    jsonb_build_object('member', m.full_name, 'amount', v_row.amount, 'plan', v_plan_name, 'method', v_row.method, 'ends_on', v_end), null);
  return to_jsonb(v_row) || jsonb_build_object('member_name', m.full_name, 'member_phone', m.phone);
end $$;

create or replace function public.void_payment(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.payments; v_today date := public.gym_today(); v_tz text;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  select * into v from public.payments where id = p_id for update;
  if not found then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if v.status = 'voided' then raise exception 'payment_voided' using errcode = 'P0001'; end if;
  select timezone into v_tz from public.gyms where id = v.gym_id;
  -- a front-desk manager may only undo their own mistake on the same day; anything else needs the owner
  if not public.is_owner() and (v.recorded_by is distinct from auth.uid() or (v.created_at at time zone coalesce(v_tz, 'Africa/Harare'))::date <> v_today) then
    raise exception 'void_requires_owner' using errcode = '42501';
  end if;
  update public.payments set status = 'voided', void_reason = btrim(p_reason), voided_by = auth.uid(), voided_at = now()
   where id = p_id returning * into v;
  perform public._refresh_member(v.member_id);
  perform public.log_audit('payment.void', 'payments', p_id, jsonb_build_object('receipt', v.receipt_no, 'amount', v.amount, 'plan', v.plan_name), null, btrim(p_reason));
  return to_jsonb(v);
end $$;

-- ------------------------------------------------------------ members
create or replace function public.add_member(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := public.current_gym_id(); v_today date := public.gym_today(); v_id uuid; v_pay jsonb; v_phone text := btrim(coalesce(p->>'phone', ''));
begin
  if not public.is_staff() or v_gym is null then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('add_member', 60, 60);
  if coalesce((p->>'allow_duplicate')::boolean, false) is false and exists (
       select 1 from public.members where status = 'active' and phone_key = right(regexp_replace(v_phone, '\D', '', 'g'), 9)) then
    raise exception 'phone_exists' using errcode = '23505';
  end if;
  insert into public.members (gym_id, member_no, full_name, phone, gender, birthday, goal, emergency_name, emergency_phone, notes, source, referred_by, joined_on, created_by)
  values (v_gym, public._next_member_no(), btrim(regexp_replace(coalesce(p->>'full_name', ''), '\s+', ' ', 'g')), v_phone,
          nullif(p->>'gender', ''), nullif(p->>'birthday', '')::date, nullif(p->>'goal', ''),
          nullif(btrim(p->>'emergency_name'), ''), nullif(btrim(p->>'emergency_phone'), ''), nullif(btrim(p->>'notes'), ''),
          coalesce(nullif(p->>'source', ''), 'walk_in'), nullif(p->>'referred_by', '')::uuid,
          coalesce(nullif(p->>'joined_on', '')::date, v_today), auth.uid())
  returning id into v_id;
  perform public.log_audit('member.add', 'members', v_id, null, jsonb_build_object('full_name', btrim(p->>'full_name'), 'phone', v_phone), null);
  -- the desk usually takes the first payment while signing someone up
  if jsonb_typeof(p->'payment') = 'object' then
    v_pay := public.record_payment(v_id, p->'payment');
  end if;
  return jsonb_build_object('id', v_id, 'payment', v_pay);
end $$;

create or replace function public.update_member(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_before public.members; v_after public.members;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_before from public.members where id = p_id for update;
  if not found then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  update public.members set
    full_name = coalesce(nullif(btrim(regexp_replace(coalesce(p->>'full_name', ''), '\s+', ' ', 'g')), ''), full_name),
    phone = coalesce(nullif(btrim(p->>'phone'), ''), phone),
    gender = case when p ? 'gender' then nullif(p->>'gender', '') else gender end,
    birthday = case when p ? 'birthday' then nullif(p->>'birthday', '')::date else birthday end,
    goal = case when p ? 'goal' then nullif(p->>'goal', '') else goal end,
    emergency_name = case when p ? 'emergency_name' then nullif(btrim(p->>'emergency_name'), '') else emergency_name end,
    emergency_phone = case when p ? 'emergency_phone' then nullif(btrim(p->>'emergency_phone'), '') else emergency_phone end,
    notes = case when p ? 'notes' then nullif(btrim(p->>'notes'), '') else notes end,
    source = coalesce(nullif(p->>'source', ''), source),
    joined_on = coalesce(nullif(p->>'joined_on', '')::date, joined_on)
  where id = p_id returning * into v_after;
  perform public.log_audit('member.update', 'members', p_id,
    jsonb_build_object('full_name', v_before.full_name, 'phone', v_before.phone),
    jsonb_build_object('full_name', v_after.full_name, 'phone', v_after.phone), null);
  return to_jsonb(v_after);
end $$;

create or replace function public.set_member_archived(p_id uuid, p_archived boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.members;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_archived and length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  update public.members set status = case when p_archived then 'archived' else 'active' end where id = p_id returning * into v;
  if not found then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  perform public.log_audit(case when p_archived then 'member.archive' else 'member.restore' end, 'members', p_id, null,
    jsonb_build_object('full_name', v.full_name), nullif(btrim(coalesce(p_reason, '')), ''));
  return to_jsonb(v);
end $$;

-- search and filter: all / active (paid up) / expiring (next 7 days) / expired / none (never paid) / archived
create or replace function public.list_members(p_q text default null, p_filter text default 'all', p_limit integer default 30, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := public.gym_today(); v_q text := nullif(btrim(coalesce(p_q, '')), ''); v_digits text; v_rows jsonb; v_total integer;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  v_digits := nullif(regexp_replace(regexp_replace(coalesce(v_q, ''), '\D', '', 'g'), '^(263|0)', ''), '');
  with f as (
    select m.* from public.members m
    where (case coalesce(p_filter, 'all')
             when 'archived' then m.status = 'archived'
             when 'active' then m.status = 'active' and m.expires_on >= v_today
             when 'expiring' then m.status = 'active' and m.expires_on between v_today and v_today + 7
             when 'expired' then m.status = 'active' and m.expires_on < v_today
             when 'none' then m.status = 'active' and m.expires_on is null
             else m.status = 'active' end)
      and (v_q is null
           or m.full_name ilike '%' || v_q || '%'
           or (v_digits is not null and length(v_digits) >= 3 and m.phone_key like '%' || v_digits || '%')
           or (v_q ~ '^#?[0-9]{1,6}$' and m.member_no = (regexp_replace(v_q, '\D', '', 'g'))::integer))
  ), page as (
    select f.id, f.member_no, f.full_name, f.phone, f.gender, f.goal, f.expires_on, f.last_plan, f.last_checkin_at, f.visits, f.joined_on, f.status, f.birthday,
           case when p_filter in ('expiring', 'expired') then coalesce(abs(f.expires_on - v_today), 9999) else 0 end as sort_key
    from f order by sort_key, f.full_name limit greatest(1, least(coalesce(p_limit, 30), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select (select count(*) from f), coalesce((select jsonb_agg(to_jsonb(page) - 'sort_key' order by page.sort_key, page.full_name) from page), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'today', v_today);
end $$;

-- ------------------------------------------------------------ check-in
create or replace function public.check_in(p_member uuid, p_force boolean default false, p_method text default 'desk') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := public.current_gym_id(); v_today date := public.gym_today(); m public.members; v_last public.checkins; v_paid boolean;
  v_kiosk boolean := coalesce(p_method, '') = 'kiosk';
begin
  if not public.is_staff() or v_gym is null then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('check_in', 120, 60);
  select * into m from public.members where id = p_member for update;
  if not found then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  if m.status <> 'active' then raise exception 'member_archived' using errcode = 'P0001'; end if;
  v_paid := m.expires_on is not null and m.expires_on >= v_today;
  -- the same person tapped twice within 2 hours counts once
  select * into v_last from public.checkins where member_id = m.id and checked_in_at > now() - interval '2 hours' order by checked_in_at desc limit 1;
  if found then
    return jsonb_build_object('status', 'already', 'member', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on, 'paid', v_paid, 'at', v_last.checked_in_at);
  end if;
  -- no valid membership: the desk decides (the kiosk never lets someone in unpaid)
  if not v_paid and (v_kiosk or not coalesce(p_force, false)) then
    return jsonb_build_object('status', case when m.expires_on is null then 'no_membership' else 'expired' end,
      'member', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on, 'paid', false);
  end if;
  insert into public.checkins (gym_id, member_id, local_date, method, unpaid, by_user)
    values (v_gym, m.id, v_today, case when v_kiosk then 'kiosk' else 'desk' end, not v_paid, auth.uid());
  update public.members set last_checkin_at = now(), visits = visits + 1 where id = m.id;
  return jsonb_build_object('status', 'ok', 'member', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on,
    'paid', v_paid, 'visits', m.visits + 1, 'days_left', case when v_paid then m.expires_on - v_today end);
end $$;

-- the kiosk on the front desk tablet: a member types their phone number. Only a full number matches, and only a first name is shown.
create or replace function public.kiosk_find(p_phone text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_key text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9); v_today date := public.gym_today();
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(v_key) < 9 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id,
      'name', split_part(m.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(m.full_name, ' ', 2), ''), 1) || '.', ''),
      'member_no', m.member_no, 'paid', m.expires_on is not null and m.expires_on >= v_today, 'expires_on', m.expires_on) order by m.full_name)
    from public.members m where m.phone_key = v_key and m.status = 'active'), '[]'::jsonb);
end $$;

-- ------------------------------------------------------------ membership plans
create or replace function public.upsert_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.membership_plans; v_id uuid := nullif(p->>'id', '')::uuid;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_id is null then
    insert into public.membership_plans (name, duration_value, duration_unit, price, description, active, public, sort)
    values (btrim(p->>'name'), (p->>'duration_value')::integer, p->>'duration_unit', (p->>'price')::numeric, nullif(btrim(p->>'description'), ''),
            coalesce((p->>'active')::boolean, true), coalesce((p->>'public')::boolean, true),
            coalesce((p->>'sort')::integer, (select coalesce(max(sort), 0) + 1 from public.membership_plans)))
    returning * into v;
    perform public.log_audit('plan.add', 'membership_plans', v.id, null, to_jsonb(v), null);
  else
    update public.membership_plans set
      name = coalesce(nullif(btrim(p->>'name'), ''), name),
      duration_value = coalesce((p->>'duration_value')::integer, duration_value),
      duration_unit = coalesce(nullif(p->>'duration_unit', ''), duration_unit),
      price = coalesce((p->>'price')::numeric, price),
      description = case when p ? 'description' then nullif(btrim(p->>'description'), '') else description end,
      active = coalesce((p->>'active')::boolean, active),
      public = coalesce((p->>'public')::boolean, public),
      sort = coalesce((p->>'sort')::integer, sort)
    where id = v_id returning * into v;
    if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
    perform public.log_audit('plan.update', 'membership_plans', v.id, null, to_jsonb(v), null);
  end if;
  return to_jsonb(v);
end $$;

-- ------------------------------------------------------------ leads (free-trial requests)
create or replace function public.add_lead(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.leads; v_trial date := nullif(p->>'trial_on', '')::date;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('add_lead', 60, 60);
  insert into public.leads (full_name, phone, goal, preferred_time, source, status, trial_on, notes, created_by)
  values (btrim(regexp_replace(coalesce(p->>'full_name', ''), '\s+', ' ', 'g')), btrim(p->>'phone'), nullif(p->>'goal', ''), nullif(p->>'preferred_time', ''),
          coalesce(nullif(p->>'source', ''), 'walk_in'),
          coalesce(nullif(p->>'status', ''), case when v_trial is not null then 'trial_booked' else 'new' end),
          v_trial, nullif(btrim(p->>'notes'), ''), auth.uid())
  returning * into v;
  perform public.log_audit('lead.add', 'leads', v.id, null, jsonb_build_object('full_name', v.full_name, 'source', v.source), null);
  return to_jsonb(v);
end $$;

create or replace function public.update_lead(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.leads;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.leads set
    full_name = coalesce(nullif(btrim(regexp_replace(coalesce(p->>'full_name', ''), '\s+', ' ', 'g')), ''), full_name),
    phone = coalesce(nullif(btrim(p->>'phone'), ''), phone),
    goal = case when p ? 'goal' then nullif(p->>'goal', '') else goal end,
    preferred_time = case when p ? 'preferred_time' then nullif(p->>'preferred_time', '') else preferred_time end,
    status = coalesce(nullif(p->>'status', ''), case when p ? 'trial_on' and nullif(p->>'trial_on', '') is not null and status in ('new', 'contacted') then 'trial_booked' else status end),
    trial_on = case when p ? 'trial_on' then nullif(p->>'trial_on', '')::date else trial_on end,
    notes = case when p ? 'notes' then nullif(btrim(p->>'notes'), '') else notes end
  where id = p_id returning * into v;
  if not found then raise exception 'lead_not_found' using errcode = 'P0002'; end if;
  perform public.log_audit('lead.update', 'leads', p_id, null, jsonb_build_object('status', v.status, 'trial_on', v.trial_on), null);
  return to_jsonb(v);
end $$;

-- the lead signs up: a member is made from their details (and the first payment, if the desk takes one)
create or replace function public.convert_lead(p_id uuid, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; v_res jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into l from public.leads where id = p_id for update;
  if not found then raise exception 'lead_not_found' using errcode = 'P0002'; end if;
  if l.member_id is not null then raise exception 'lead_already_joined' using errcode = 'P0001'; end if;
  v_res := public.add_member(jsonb_build_object('full_name', l.full_name, 'phone', l.phone, 'goal', l.goal, 'source', l.source, 'allow_duplicate', true)
                             || coalesce(p, '{}'::jsonb));
  update public.leads set status = 'joined', member_id = (v_res->>'id')::uuid where id = p_id;
  return v_res;
end $$;

-- the gym's public join page (no sign-in). A hidden field catches bots; at most 30 requests an hour per gym.
create or replace function public.public_join(p_slug text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.gyms; v_phone text := btrim(coalesce(p->>'phone', '')); v_name text := btrim(regexp_replace(coalesce(p->>'full_name', ''), '\s+', ' ', 'g'));
  v_goal text := case when p->>'goal' in ('lose_weight', 'build_muscle', 'get_fitter', 'other') then p->>'goal' end;
  v_time text := case when p->>'preferred_time' in ('morning', 'afternoon', 'evening') then p->>'preferred_time' end;
  v_existing uuid; v_id uuid;
begin
  if coalesce(p->>'website', '') <> '' then raise exception 'bad_request' using errcode = '22023'; end if;
  select * into g from public.gyms where slug = lower(btrim(coalesce(p_slug, '')));
  if not found or g.status = 'suspended' then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  if g.status = 'locked' then raise exception 'gym_paused' using errcode = 'P0001'; end if;
  if length(v_name) < 2 or length(v_name) > 80 or v_name ~ '[<>]' then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_phone !~ '^\+?[0-9 ()-]{7,20}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  perform set_config('app.gym_id', g.id::text, true);
  if (select count(*) from public.leads where gym_id = g.id and source = 'join_link' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- the same number twice in a day updates the first request instead of making a second one
  select id into v_existing from public.leads
   where gym_id = g.id and right(regexp_replace(phone, '\D', '', 'g'), 9) = right(regexp_replace(v_phone, '\D', '', 'g'), 9)
     and created_at > now() - interval '1 day' order by created_at desc limit 1;
  if v_existing is not null then
    update public.leads set full_name = v_name, goal = coalesce(v_goal, goal), preferred_time = coalesce(v_time, preferred_time) where id = v_existing;
  else
    insert into public.leads (gym_id, full_name, phone, goal, preferred_time, source, status, notes)
    values (g.id, v_name, v_phone, v_goal, v_time, 'join_link', 'new', nullif(left(btrim(coalesce(p->>'notes', '')), 300), ''))
    returning id into v_id;
    perform public.log_audit('lead.join_link', 'leads', v_id, null, jsonb_build_object('full_name', v_name), null);
  end if;
  return jsonb_build_object('ok', true, 'gym', g.name, 'phone', g.phone);
end $$;

-- ------------------------------------------------------------ WhatsApp follow-ups
create or replace function public.log_followup(p_kind text, p_member uuid default null, p_lead uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('followup', 150, 60);
  if p_member is not null and not exists (select 1 from public.members where id = p_member) then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  if p_lead is not null and not exists (select 1 from public.leads where id = p_lead) then raise exception 'lead_not_found' using errcode = 'P0002'; end if;
  insert into public.followups (kind, member_id, lead_id, sent_by) values (p_kind, p_member, p_lead, auth.uid());
  if p_lead is not null then
    update public.leads set last_contacted_at = now(), status = case when status = 'new' then 'contacted' else status end where id = p_lead;
  end if;
end $$;

-- who to message today, each list skips people already messaged recently
create or replace function public.followup_queue() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := public.gym_today(); v_review text;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select review_link into v_review from public.gyms where id = public.current_gym_id();
  return jsonb_build_object(
    'today', v_today,
    'expiring', coalesce((select jsonb_agg(to_jsonb(x) order by x.expires_on, x.full_name) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan from public.members m
         where m.status = 'active' and m.expires_on between v_today and v_today + 3
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'expiring' and f.sent_at > now() - interval '5 days')
         order by m.expires_on limit 50) x), '[]'::jsonb),
    'expired', coalesce((select jsonb_agg(to_jsonb(x) order by x.expires_on desc, x.full_name) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan from public.members m
         where m.status = 'active' and m.expires_on between v_today - 30 and v_today - 1
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'expired' and f.sent_at > now() - interval '7 days')
         order by m.expires_on desc limit 50) x), '[]'::jsonb),
    'inactive', coalesce((select jsonb_agg(to_jsonb(x) order by x.days desc) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan,
               (v_today - coalesce((m.last_checkin_at at time zone 'Africa/Harare')::date, m.joined_on)) as days
          from public.members m
         where m.status = 'active' and m.expires_on >= v_today and m.joined_on <= v_today - 7
           and coalesce((m.last_checkin_at at time zone 'Africa/Harare')::date, m.joined_on) <= v_today - 7
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'inactive' and f.sent_at > now() - interval '7 days')
         order by 6 desc limit 50) x), '[]'::jsonb),
    'welcome', coalesce((select jsonb_agg(to_jsonb(x) order by x.joined_on desc) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan, m.joined_on from public.members m
         where m.status = 'active' and m.joined_on >= v_today - 3
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'welcome')
         order by m.joined_on desc limit 50) x), '[]'::jsonb),
    'day7', coalesce((select jsonb_agg(to_jsonb(x) order by x.joined_on) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan, m.joined_on from public.members m
         where m.status = 'active' and m.joined_on between v_today - 10 and v_today - 7
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'day7')
         order by m.joined_on limit 50) x), '[]'::jsonb),
    'review', case when v_review is null then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(x) order by x.visits desc) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan, m.visits from public.members m
         where m.status = 'active' and m.visits >= 8
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'review')
         order by m.visits desc limit 50) x), '[]'::jsonb) end,
    'birthday', coalesce((select jsonb_agg(to_jsonb(x) order by x.full_name) from (
        select m.id, m.full_name, m.phone, m.expires_on, m.last_plan from public.members m
         where m.status = 'active' and m.birthday is not null and to_char(m.birthday, 'MM-DD') = to_char(v_today, 'MM-DD')
           and not exists (select 1 from public.followups f where f.member_id = m.id and f.kind = 'birthday' and f.sent_at > now() - interval '300 days')
         order by m.full_name limit 50) x), '[]'::jsonb),
    'leads', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (
        select l.id, l.full_name, l.phone, l.goal, l.preferred_time, l.source, l.created_at from public.leads l
         where l.status = 'new' and l.created_at > now() - interval '30 days'
           and not exists (select 1 from public.followups f where f.lead_id = l.id and f.kind = 'lead')
         order by l.created_at limit 50) x), '[]'::jsonb),
    'trials', coalesce((select jsonb_agg(to_jsonb(x) order by x.trial_on) from (
        select l.id, l.full_name, l.phone, l.trial_on from public.leads l
         where l.status = 'trial_booked' and l.trial_on between v_today and v_today + 1
           and not exists (select 1 from public.followups f where f.lead_id = l.id and f.kind = 'trial' and f.sent_at > now() - interval '2 days')
         order by l.trial_on limit 50) x), '[]'::jsonb));
end $$;

-- ------------------------------------------------------------ expenses
create or replace function public.add_expense(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.expenses; v_key uuid := coalesce(nullif(p->>'key', '')::uuid, gen_random_uuid()); v_today date := public.gym_today(); v_on date;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('add_expense', 60, 60);
  select * into v from public.expenses where idempotency_key = v_key;
  if found then return to_jsonb(v); end if;
  v_on := coalesce(nullif(p->>'spent_on', '')::date, v_today);
  if v_on > v_today or v_on < v_today - 366 then raise exception 'invalid_date' using errcode = '22023'; end if;
  insert into public.expenses (category, description, amount, spent_on, idempotency_key, recorded_by)
  values (coalesce(nullif(p->>'category', ''), 'other'), btrim(coalesce(p->>'description', '')), nullif(p->>'amount', '')::numeric, v_on, v_key, auth.uid())
  returning * into v;
  perform public.log_audit('expense.add', 'expenses', v.id, null, jsonb_build_object('amount', v.amount, 'description', v.description, 'category', v.category), null);
  return to_jsonb(v);
end $$;

create or replace function public.void_expense(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.expenses; v_today date := public.gym_today(); v_tz text;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'reason_required' using errcode = '22023'; end if;
  select * into v from public.expenses where id = p_id for update;
  if not found then raise exception 'expense_not_found' using errcode = 'P0002'; end if;
  if v.status = 'voided' then raise exception 'expense_voided' using errcode = 'P0001'; end if;
  select timezone into v_tz from public.gyms where id = v.gym_id;
  if not public.is_owner() and (v.recorded_by is distinct from auth.uid() or (v.created_at at time zone coalesce(v_tz, 'Africa/Harare'))::date <> v_today) then
    raise exception 'void_requires_owner' using errcode = '42501';
  end if;
  update public.expenses set status = 'voided', void_reason = btrim(p_reason), voided_by = auth.uid(), voided_at = now() where id = p_id returning * into v;
  perform public.log_audit('expense.void', 'expenses', p_id, jsonb_build_object('amount', v.amount, 'description', v.description), null, btrim(p_reason));
  return to_jsonb(v);
end $$;

-- ------------------------------------------------------------ dashboard and reports
create or replace function public.gym_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := public.gym_today(); v_month date; v_last date; v jsonb; v_money jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  v_month := date_trunc('month', v_today)::date;
  v_last := (date_trunc('month', v_today) - interval '1 month')::date;
  select jsonb_build_object(
    'today', v_today,
    'members', count(*) filter (where status = 'active'),
    'paid', count(*) filter (where status = 'active' and expires_on >= v_today),
    'expiring_7d', count(*) filter (where status = 'active' and expires_on between v_today and v_today + 7),
    'expired_30d', count(*) filter (where status = 'active' and expires_on between v_today - 30 and v_today - 1),
    'never_paid', count(*) filter (where status = 'active' and expires_on is null),
    'new_this_month', count(*) filter (where status = 'active' and joined_on >= v_month),
    'birthdays_today', count(*) filter (where status = 'active' and birthday is not null and to_char(birthday, 'MM-DD') = to_char(v_today, 'MM-DD')))
  into v from public.members;
  v := v || jsonb_build_object(
    'checkins_today', (select count(*) from public.checkins where local_date = v_today),
    'checkins_7d', (select count(*) from public.checkins where local_date > v_today - 7),
    'by_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'n', (select count(*) from public.checkins c where c.local_date = d::date)) order by d)
                 from generate_series(v_today - 6, v_today, interval '1 day') d),
    'leads_new', (select count(*) from public.leads where status = 'new'),
    'trials_upcoming', (select count(*) from public.leads where status = 'trial_booked' and trial_on between v_today and v_today + 7));
  if public.is_manager() then
    v_money := jsonb_build_object(
      'today', (select coalesce(sum(amount), 0) from public.payments where status = 'recorded' and paid_on = v_today),
      'month', (select coalesce(sum(amount), 0) from public.payments where status = 'recorded' and paid_on >= v_month),
      'last_month', (select coalesce(sum(amount), 0) from public.payments where status = 'recorded' and paid_on >= v_last and paid_on < v_month),
      'expenses_month', (select coalesce(sum(amount), 0) from public.expenses where status = 'recorded' and spent_on >= v_month),
      'renewals_month', (select count(*) from public.payments p where p.status = 'recorded' and p.paid_on >= v_month
                           and exists (select 1 from public.payments q where q.member_id = p.member_id and q.status = 'recorded' and q.starts_on < p.starts_on)));
  end if;
  return v || jsonb_build_object('money', v_money);
end $$;

create or replace function public.gym_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := public.gym_today(); v_tz text;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'invalid_period' using errcode = '22023'; end if;
  select coalesce(timezone, 'Africa/Harare') into v_tz from public.gyms where id = public.current_gym_id();
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'revenue', (select coalesce(sum(amount), 0) from public.payments where status = 'recorded' and paid_on between p_from and p_to),
    'payments', (select count(*) from public.payments where status = 'recorded' and paid_on between p_from and p_to),
    'by_method', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'amount', s, 'n', n) order by s desc)
       from (select method, sum(amount) s, count(*) n from public.payments where status = 'recorded' and paid_on between p_from and p_to group by method) x), '[]'::jsonb),
    'by_plan', coalesce((select jsonb_agg(jsonb_build_object('plan', plan_name, 'amount', s, 'n', n) order by s desc)
       from (select plan_name, sum(amount) s, count(*) n from public.payments where status = 'recorded' and paid_on between p_from and p_to group by plan_name) x), '[]'::jsonb),
    'expenses', (select coalesce(sum(amount), 0) from public.expenses where status = 'recorded' and spent_on between p_from and p_to),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category', category, 'amount', s) order by s desc)
       from (select category, sum(amount) s from public.expenses where status = 'recorded' and spent_on between p_from and p_to group by category) x), '[]'::jsonb),
    'new_members', (select count(*) from public.members where joined_on between p_from and p_to),
    'renewals', (select count(*) from public.payments p where p.status = 'recorded' and p.paid_on between p_from and p_to
                   and exists (select 1 from public.payments q where q.member_id = p.member_id and q.status = 'recorded' and q.starts_on < p.starts_on)),
    'lapsed', (select count(*) from public.members m where m.status = 'active' and m.expires_on between p_from and least(p_to, v_today - 1)),
    'active_now', (select count(*) from public.members where status = 'active' and expires_on >= v_today),
    'checkins', (select count(*) from public.checkins where local_date between p_from and p_to),
    'unique_visitors', (select count(distinct member_id) from public.checkins where local_date between p_from and p_to),
    'by_weekday', (select jsonb_agg(jsonb_build_object('dow', d, 'n', (select count(*) from public.checkins c where c.local_date between p_from and p_to and extract(isodow from c.local_date) = d)) order by d)
                     from generate_series(1, 7) d),
    'by_hour', coalesce((select jsonb_agg(jsonb_build_object('hour', h, 'n', n) order by h)
       from (select extract(hour from c.checked_in_at at time zone v_tz)::int h, count(*) n from public.checkins c where c.local_date between p_from and p_to group by 1) x), '[]'::jsonb),
    'top_members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.full_name, 'visits', x.n) order by x.n desc, m.full_name)
       from (select member_id, count(*) n from public.checkins where local_date between p_from and p_to group by member_id order by count(*) desc limit 5) x
       join public.members m on m.id = x.member_id), '[]'::jsonb),
    'leads_new', (select count(*) from public.leads where (created_at at time zone v_tz)::date between p_from and p_to),
    'leads_joined', (select count(*) from public.leads where status = 'joined' and (updated_at at time zone v_tz)::date between p_from and p_to),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'n', n) order by n desc)
       from (select source, count(*) n from public.members where joined_on between p_from and p_to group by source) x), '[]'::jsonb));
end $$;

create or replace function public.revenue_months(p_months integer default 6) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := public.gym_today(); v_n integer := greatest(1, least(coalesce(p_months, 6), 24));
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
      'revenue', (select coalesce(sum(amount), 0) from public.payments where status = 'recorded' and paid_on >= m::date and paid_on < (m + interval '1 month')::date),
      'expenses', (select coalesce(sum(amount), 0) from public.expenses where status = 'recorded' and spent_on >= m::date and spent_on < (m + interval '1 month')::date),
      'new_members', (select count(*) from public.members where joined_on >= m::date and joined_on < (m + interval '1 month')::date)) order by m)
    from generate_series(date_trunc('month', v_today) - make_interval(months => v_n - 1), date_trunc('month', v_today), interval '1 month') m);
end $$;

-- ------------------------------------------------------------ the gym's own details
create or replace function public.update_gym_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := public.current_gym_id(); v_before jsonb; v_after jsonb;
begin
  if not public.is_manager() or v_gym is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select to_jsonb(g) - 'receipt_counter' - 'member_counter' - 'templates' into v_before from public.gyms g where id = v_gym;
  update public.gyms set
    name = coalesce(nullif(btrim(p->>'name'), ''), name),
    tagline = case when p ? 'tagline' then nullif(btrim(p->>'tagline'), '') else tagline end,
    brand_color = coalesce(nullif(p->>'brand_color', ''), brand_color),
    brand_color_2 = coalesce(nullif(p->>'brand_color_2', ''), brand_color_2),
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    phone = case when p ? 'phone' then nullif(btrim(p->>'phone'), '') else phone end,
    email = case when p ? 'email' then nullif(btrim(p->>'email'), '') else email end,
    review_link = case when p ? 'review_link' then nullif(btrim(p->>'review_link'), '') else review_link end,
    opening_hours = case when p ? 'opening_hours' then nullif(btrim(p->>'opening_hours'), '') else opening_hours end,
    currency = coalesce(upper(nullif(p->>'currency', '')), currency)
  where id = v_gym;
  select to_jsonb(g) - 'receipt_counter' - 'member_counter' - 'templates' into v_after from public.gyms g where id = v_gym;
  perform public.log_audit('gym.update_profile', 'gyms', v_gym, v_before, v_after, null);
  return v_after;
end $$;

-- the gym's own WhatsApp wording; an empty value goes back to SimbaDesk's default wording
create or replace function public.update_templates(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_gym uuid := public.current_gym_id(); k text; v_new jsonb;
begin
  if not public.is_manager() or v_gym is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'invalid_template' using errcode = '22023'; end if;
  select templates into v_new from public.gyms where id = v_gym;
  for k in select jsonb_object_keys(p) loop
    if k not in ('expiring', 'expired', 'inactive', 'welcome', 'day7', 'review', 'lead', 'trial', 'receipt', 'birthday') then
      raise exception 'invalid_template' using errcode = '22023';
    end if;
    if p->>k is null or btrim(p->>k) = '' then v_new := v_new - k;
    elsif length(p->>k) > 600 then raise exception 'template_too_long' using errcode = '22023';
    else v_new := v_new || jsonb_build_object(k, btrim(p->>k));
    end if;
  end loop;
  update public.gyms set templates = v_new where id = v_gym;
  perform public.log_audit('gym.update_templates', 'gyms', v_gym, null, v_new, null);
  return v_new;
end $$;

create or replace function public.gym_onboarding() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'onboarded', g.onboarded_at is not null,
    'has_details', g.phone is not null and (g.city is not null or g.address is not null),
    'plans', (select count(*) from public.membership_plans where active),
    'members', (select count(*) from public.members where status = 'active'),
    'staff', (select count(*) from public.profiles where active),
    'trial_ends_at', g.trial_ends_at, 'status', g.status, 'plan', g.plan)
  from public.gyms g where g.id = public.current_gym_id() and public.is_staff()
$$;

create or replace function public.finish_onboarding() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.gyms set onboarded_at = coalesce(onboarded_at, now()) where id = public.current_gym_id();
end $$;

-- ------------------------------------------------------------ staff on/off
create or replace function public.set_staff_active(p_id uuid, p_active boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.profiles;
begin
  if not public.is_manager() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id = auth.uid() then raise exception 'cannot_change_self' using errcode = '42501'; end if;
  select * into v from public.profiles where id = p_id for update;
  if not found then raise exception 'staff_not_found' using errcode = 'P0002'; end if;
  if v.role = 'owner' and not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set active = p_active where id = p_id returning * into v;
  perform public.log_audit(case when p_active then 'staff.activate' else 'staff.deactivate' end, 'profiles', p_id, null,
    jsonb_build_object('full_name', v.full_name, 'role', v.role), null);
  return to_jsonb(v);
end $$;
