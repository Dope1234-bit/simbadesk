-- simbadesk_07_perf
-- SimbaDesk 7: performance advisor fixes. auth.uid() is read once per query, and every foreign key has an index.
alter policy platform_admins_self on public.platform_admins using (user_id = (select auth.uid()));
alter policy profiles_read on public.profiles using ((id = (select auth.uid())) or ((select public.current_app_role()) is not null));

create index if not exists billing_payments_plan_idx on public.billing_payments (plan);
create index if not exists followups_gym_idx on public.followups (gym_id, sent_at desc);
create index if not exists leads_member_idx on public.leads (member_id);
create index if not exists members_referred_by_idx on public.members (referred_by);
create index if not exists payments_plan_idx on public.payments (plan_id);
