-- simbadesk_08_member_app_offline
-- The members' own app (check in by scanning the door code) and offline check-in
-- (member phones and the door tablet queue check-ins and send them when the network is back).

alter table public.gyms add column if not exists door_code text not null default upper(substr(md5(gen_random_uuid()::text), 1, 6));
alter table public.gyms add constraint gyms_door_code_check check (door_code ~ '^[A-Z0-9]{4,12}$');
alter table public.members add column if not exists app_hash text;
create unique index if not exists members_app_hash_idx on public.members (app_hash) where app_hash is not null;
alter table public.checkins add column if not exists client_id uuid;
create unique index if not exists checkins_client_idx on public.checkins (client_id) where client_id is not null;
alter table public.checkins drop constraint if exists checkins_method_check;
alter table public.checkins add constraint checkins_method_check check (method in ('desk', 'kiosk', 'member_app'));

create or replace function public._member_checkin(m public.members, p_at timestamptz, p_method text, p_client uuid, p_by uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_at timestamptz := coalesce(p_at, now()); v_tz text; v_date date; v_last public.checkins; v_paid boolean;
begin
  if p_client is not null and exists (select 1 from public.checkins where client_id = p_client) then
    return jsonb_build_object('status', 'synced', 'member', m.full_name);
  end if;
  if v_at > now() + interval '10 minutes' or v_at < now() - interval '72 hours' then
    return jsonb_build_object('status', 'too_old', 'member', m.full_name);
  end if;
  if m.status <> 'active' then return jsonb_build_object('status', 'archived', 'member', m.full_name); end if;
  select timezone into v_tz from public.gyms where id = m.gym_id;
  v_date := (v_at at time zone coalesce(v_tz, 'Africa/Harare'))::date;
  v_paid := m.expires_on is not null and m.expires_on >= v_date;
  select * into v_last from public.checkins
   where member_id = m.id and checked_in_at between v_at - interval '2 hours' and v_at + interval '2 hours'
   order by checked_in_at desc limit 1;
  if found then
    return jsonb_build_object('status', 'already', 'member', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on, 'paid', v_paid, 'at', v_last.checked_in_at);
  end if;
  if not v_paid then
    return jsonb_build_object('status', case when m.expires_on is null then 'no_membership' else 'expired' end,
      'member', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on, 'paid', false);
  end if;
  insert into public.checkins (gym_id, member_id, checked_in_at, local_date, method, unpaid, by_user, client_id)
    values (m.gym_id, m.id, v_at, v_date, p_method, false, p_by, p_client);
  update public.members set last_checkin_at = greatest(coalesce(last_checkin_at, v_at), v_at), visits = visits + 1 where id = m.id;
  return jsonb_build_object('status', 'ok', 'member', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on,
    'paid', true, 'visits', m.visits + 1, 'days_left', m.expires_on - v_date, 'at', v_at);
end $$;

create or replace function public.kiosk_roster()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_staff() or public.current_gym_id() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'k', m.phone_key,
      'name', split_part(m.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(m.full_name, ' ', 2), ''), 1) || '.', ''),
      'no', m.member_no, 'exp', m.expires_on))
    from public.members m where m.status = 'active' and m.phone_key is not null), '[]'::jsonb);
end $$;

create or replace function public.checkin_sync(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare it jsonb; m public.members; out jsonb := '[]'::jsonb; r jsonb;
begin
  if not public.is_staff() or public.current_gym_id() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then raise exception 'bad_request' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from public.members where id = (it->>'member_id')::uuid for update;
    if not found then r := jsonb_build_object('status', 'member_not_found');
    else r := public._member_checkin(m, (it->>'at')::timestamptz, 'kiosk', (it->>'client_id')::uuid, auth.uid()); end if;
    out := out || jsonb_build_array(r || jsonb_build_object('client_id', it->>'client_id'));
  end loop;
  return out;
end $$;

create or replace function public.member_app_link(p_member uuid)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_slug text; v_secret text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''); v_id uuid;
begin
  if not public.is_staff() or public.current_gym_id() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.members set app_hash = encode(sha256(convert_to(v_secret, 'UTF8')), 'hex')
   where id = p_member and status = 'active' returning id into v_id;
  if v_id is null then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  select slug into v_slug from public.gyms where id = public.current_gym_id();
  perform public.log_audit('member.app_link', 'members', v_id, null, null, null);
  return v_slug || '.' || v_secret;
end $$;

create or replace function public._member_by_token(p_token text)
returns public.members language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.gyms; m public.members;
begin
  select * into g from public.gyms where slug = lower(split_part(coalesce(p_token, ''), '.', 1));
  if not found or g.status = 'suspended' then raise exception 'link_invalid' using errcode = 'P0002'; end if;
  perform set_config('app.gym_id', g.id::text, true);
  select * into m from public.members
   where gym_id = g.id and status = 'active' and length(split_part(p_token, '.', 2)) >= 32
     and app_hash = encode(sha256(convert_to(split_part(p_token, '.', 2), 'UTF8')), 'hex');
  if not found then raise exception 'link_invalid' using errcode = 'P0002'; end if;
  return m;
end $$;

create or replace function public.member_app(p_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.gyms; m public.members;
begin
  m := public._member_by_token(p_token);
  select * into g from public.gyms where id = m.gym_id;
  return jsonb_build_object(
    'today', (now() at time zone g.timezone)::date,
    'door_hash', encode(sha256(convert_to(g.door_code, 'UTF8')), 'hex'),
    'gym', jsonb_build_object('name', g.name, 'slug', g.slug, 'brand_color', g.brand_color, 'brand_color_2', g.brand_color_2, 'phone', g.phone,
      'address', g.address, 'city', g.city, 'opening_hours', g.opening_hours, 'currency', g.currency, 'timezone', g.timezone),
    'member', jsonb_build_object('full_name', m.full_name, 'member_no', m.member_no, 'expires_on', m.expires_on, 'last_plan', m.last_plan,
      'visits', m.visits, 'last_checkin_at', m.last_checkin_at, 'joined_on', m.joined_on),
    'recent', coalesce((select jsonb_agg(x.checked_in_at order by x.checked_in_at desc) from
      (select checked_in_at from public.checkins where member_id = m.id order by checked_in_at desc limit 12) x), '[]'::jsonb));
end $$;

create or replace function public.member_app_checkin(p_token text, p_door text, p_at timestamptz default null, p_client uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.gyms; m public.members;
begin
  m := public._member_by_token(p_token);
  select * into g from public.gyms where id = m.gym_id;
  if upper(btrim(coalesce(p_door, ''))) <> g.door_code then return jsonb_build_object('status', 'wrong_door'); end if;
  if g.status = 'locked' then return jsonb_build_object('status', 'gym_locked'); end if;
  select * into m from public.members where id = m.id for update;
  return public._member_checkin(m, p_at, 'member_app', p_client, null);
end $$;

create or replace function public.gym_new_door_code()
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v text := upper(substr(md5(gen_random_uuid()::text), 1, 6));
begin
  if not public.is_manager() or public.current_gym_id() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.gyms set door_code = v where id = public.current_gym_id();
  perform public.log_audit('gym.new_door_code', 'gyms', public.current_gym_id(), null, null, null);
  return v;
end $$;

alter function public._member_checkin(public.members, timestamptz, text, uuid, uuid) owner to app_definer;
alter function public.kiosk_roster() owner to app_definer;
alter function public.checkin_sync(jsonb) owner to app_definer;
alter function public.member_app_link(uuid) owner to app_definer;
alter function public._member_by_token(text) owner to app_definer;
alter function public.member_app(text) owner to app_definer;
alter function public.member_app_checkin(text, text, timestamptz, uuid) owner to app_definer;
alter function public.gym_new_door_code() owner to app_definer;

revoke all on function public._member_checkin(public.members, timestamptz, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public._member_by_token(text) from public, anon, authenticated;
revoke all on function public.kiosk_roster(), public.checkin_sync(jsonb), public.member_app_link(uuid), public.gym_new_door_code() from public, anon;
grant execute on function public.kiosk_roster(), public.checkin_sync(jsonb), public.member_app_link(uuid), public.gym_new_door_code() to authenticated;
revoke all on function public.member_app(text), public.member_app_checkin(text, text, timestamptz, uuid) from public;
grant execute on function public.member_app(text), public.member_app_checkin(text, text, timestamptz, uuid) to anon, authenticated;
grant execute on function public._member_checkin(public.members, timestamptz, text, uuid, uuid), public._member_by_token(text) to app_definer;
