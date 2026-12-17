-- simbadesk_05_grants_hardening
-- SimbaDesk 5/5: who may call what. Browsers read through row security and change things only through the
-- functions granted below. Gym functions run as app_definer (row security on); platform and server-only
-- functions stay with the table owner and check the caller themselves.

-- ------------------------------------------------------------ app_definer can work on the tables (row security still applies)
grant usage, create on schema public to app_definer;   -- needed to own functions in public
grant select, insert, update, delete on all tables in schema public to app_definer;
grant usage, select on all sequences in schema public to app_definer;
grant execute on all functions in schema public to app_definer;

do $$
declare f text;
begin
  foreach f in array array[
    'public._next_member_no()', 'public._next_receipt_no()', 'public._refresh_member(uuid)',
    'public.log_audit(text, text, uuid, jsonb, jsonb, text)', 'public.enforce_rate_limit(text, integer, integer)',
    'public.record_payment(uuid, jsonb)', 'public.void_payment(uuid, text)',
    'public.add_member(jsonb)', 'public.update_member(uuid, jsonb)', 'public.set_member_archived(uuid, boolean, text)',
    'public.list_members(text, text, integer, integer)', 'public.check_in(uuid, boolean, text)', 'public.kiosk_find(text)',
    'public.upsert_plan(jsonb)', 'public.add_lead(jsonb)', 'public.update_lead(uuid, jsonb)', 'public.convert_lead(uuid, jsonb)',
    'public.public_join(text, jsonb)', 'public.log_followup(text, uuid, uuid)', 'public.followup_queue()',
    'public.add_expense(jsonb)', 'public.void_expense(uuid, text)',
    'public.gym_dashboard()', 'public.gym_report(date, date)', 'public.revenue_months(integer)',
    'public.update_gym_profile(jsonb)', 'public.update_templates(jsonb)', 'public.gym_onboarding()', 'public.finish_onboarding()',
    'public.set_staff_active(uuid, boolean)', 'public.billing_submit_ecocash(text, integer, text, text)', 'public.gym_limits()'
  ] loop
    execute format('alter function %s owner to app_definer', f);
  end loop;
end $$;

-- ------------------------------------------------------------ nothing is callable unless granted here
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- used inside row-security rules while a signed-in person is reading
grant execute on function public.current_gym_id(), public.is_platform_admin(), public.current_app_role(),
  public.is_owner(), public.is_manager(), public.is_staff(), public.must_change_password(), public.account_setup_state(),
  public.gym_today() to authenticated;

-- the app's API for signed-in gym staff
grant execute on function
  public.record_payment(uuid, jsonb), public.void_payment(uuid, text),
  public.add_member(jsonb), public.update_member(uuid, jsonb), public.set_member_archived(uuid, boolean, text),
  public.list_members(text, text, integer, integer), public.check_in(uuid, boolean, text), public.kiosk_find(text),
  public.upsert_plan(jsonb), public.add_lead(jsonb), public.update_lead(uuid, jsonb), public.convert_lead(uuid, jsonb),
  public.log_followup(text, uuid, uuid), public.followup_queue(),
  public.add_expense(jsonb), public.void_expense(uuid, text),
  public.gym_dashboard(), public.gym_report(date, date), public.revenue_months(integer),
  public.update_gym_profile(jsonb), public.update_templates(jsonb), public.gym_onboarding(), public.finish_onboarding(),
  public.set_staff_active(uuid, boolean), public.billing_submit_ecocash(text, integer, text, text), public.gym_limits()
  to authenticated;

-- the SimbaDesk team (each function checks is_platform_admin itself)
grant execute on function public.platform_pending_payments(), public.platform_review_payment(uuid, boolean, text),
  public.platform_gyms(), public.platform_summary(), public.platform_update_gym(uuid, text, text, integer), public.platform_gym_staff(uuid)
  to authenticated;

-- public pages (no sign-in): sign-up code check, a gym's look, its join page
grant execute on function public.gym_code_available(text), public.gym_brand(text), public.gym_public(text), public.public_join(text, jsonb)
  to anon, authenticated;

-- ------------------------------------------------------------ tables: read only, filtered by row security
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.gyms, public.profiles, public.platform_admins, public.membership_plans, public.members, public.payments,
  public.checkins, public.leads, public.followups, public.expenses, public.audit_events, public.saas_plans, public.billing_payments
  to authenticated;
grant select on public.saas_plans to anon;

-- new tables and functions are private until a migration grants them
do $$
begin
  execute 'alter default privileges in schema public revoke all on tables from anon, authenticated';
  execute 'alter default privileges in schema public revoke execute on functions from public, anon, authenticated';
exception when others then null;
end $$;
