-- PulseNet schema 5/5: row-level security. Every table is locked; each policy opens exactly what a role needs.
-- Roles: super_admin (all platform data, can manage platform tables), support (read-only platform view),
-- owner and staff (their own operator), agent (only vouchers in batches allocated to them).

create function public.agent_batch_ids() returns setof uuid language sql stable security definer set search_path = public as $$
  select ab.batch_id from public.agent_batches ab join public.agents a on a.id = ab.agent_id
  where a.profile_id = auth.uid() and a.active
$$;

-- Clients may only disable a voucher, or re-enable a disabled one. Nothing else about a voucher changes from the browser.
create function public.guard_voucher_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.code <> old.code or new.plan_id <> old.plan_id or new.batch_id <> old.batch_id or new.operator_id <> old.operator_id
       or new.expires_at is distinct from old.expires_at or new.redeemed_at is distinct from old.redeemed_at then
      raise exception 'Voucher details cannot be changed' using errcode = '42501';
    end if;
    if not (new.status = 'disabled' or (old.status = 'disabled' and new.status = 'unused')) then
      raise exception 'Vouchers can only be disabled or re-enabled' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger vouchers_guard before update on public.vouchers for each row execute function public.guard_voucher_change();

alter table public.operators enable row level security;
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.routers enable row level security;
alter table public.plans enable row level security;
alter table public.voucher_batches enable row level security;
alter table public.vouchers enable row level security;
alter table public.customers enable row level security;
alter table public.devices enable row level security;
alter table public.sessions enable row level security;
alter table public.payments enable row level security;
alter table public.agents enable row level security;
alter table public.agent_batches enable row level security;
alter table public.agent_payouts enable row level security;
alter table public.operator_settings enable row level security;
alter table public.gateway_credentials enable row level security;  -- no policies: server-side only
alter table public.notification_recipients enable row level security;
alter table public.export_jobs enable row level security;
alter table public.audit_logs enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.invoices enable row level security;

-- operators
create policy operators_select on public.operators for select to authenticated
  using (id = public.current_operator_id() or public.is_platform_staff());
create policy operators_update on public.operators for update to authenticated
  using (id = public.current_operator_id() and public.current_role_name() = 'owner')
  with check (id = public.current_operator_id());

create policy operators_admin_update on public.operators for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- profiles (role, operator and status changes are blocked by guard_profile_change)
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  or public.is_platform_staff());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- invites
create policy invites_select on public.invites for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() = 'owner') or public.is_platform_staff());
create policy invites_insert on public.invites for insert to authenticated with check (
  (operator_id = public.current_operator_id() and public.current_role_name() = 'owner' and role in ('staff', 'agent'))
  or public.is_super_admin());
create policy invites_delete on public.invites for delete to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() = 'owner') or public.is_super_admin());

-- routers (created only through create_router)
create policy routers_select on public.routers for select to authenticated
  using (operator_id = public.current_operator_id() or public.is_platform_staff());
create policy routers_update on public.routers for update to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  with check (operator_id = public.current_operator_id());
create policy routers_delete on public.routers for delete to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'));

-- plans
create policy plans_select on public.plans for select to authenticated
  using (operator_id = public.current_operator_id() or public.is_platform_staff());
create policy plans_insert on public.plans for insert to authenticated
  with check (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'));
create policy plans_update on public.plans for update to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  with check (operator_id = public.current_operator_id());
create policy plans_delete on public.plans for delete to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'));

-- batches and vouchers (created only through generate_voucher_batch)
create policy batches_select on public.voucher_batches for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  or public.is_platform_staff() or id in (select public.agent_batch_ids()));
create policy vouchers_select on public.vouchers for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  or public.is_platform_staff() or batch_id in (select public.agent_batch_ids()));
create policy vouchers_update on public.vouchers for update to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  with check (operator_id = public.current_operator_id());

-- read-only data written by the server: customers, devices, sessions, payments
create policy customers_select on public.customers for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy devices_select on public.devices for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy sessions_select on public.sessions for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy payments_select on public.payments for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());

-- agents
create policy agents_select on public.agents for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  or profile_id = auth.uid() or public.is_platform_staff());
create policy agents_insert on public.agents for insert to authenticated
  with check (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'));
create policy agents_update on public.agents for update to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'))
  with check (operator_id = public.current_operator_id());
create policy agents_delete on public.agents for delete to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'));
create policy agent_batches_all on public.agent_batches for all to authenticated
  using (public.current_role_name() in ('owner', 'staff') and exists (select 1 from public.agents a where a.id = agent_id and a.operator_id = public.current_operator_id()))
  with check (public.current_role_name() in ('owner', 'staff') and exists (select 1 from public.agents a where a.id = agent_id and a.operator_id = public.current_operator_id())
              and exists (select 1 from public.voucher_batches b where b.id = batch_id and b.operator_id = public.current_operator_id()));
create policy agent_batches_platform on public.agent_batches for select to authenticated using (public.is_platform_staff());
create policy payouts_select on public.agent_payouts for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy payouts_insert on public.agent_payouts for insert to authenticated
  with check (operator_id = public.current_operator_id() and public.current_role_name() = 'owner');

-- settings, recipients, exports, audit log
create policy settings_select on public.operator_settings for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy settings_update on public.operator_settings for update to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() = 'owner')
  with check (operator_id = public.current_operator_id());
create policy recipients_all on public.notification_recipients for all to authenticated
  using (operator_id = public.current_operator_id() and public.current_role_name() = 'owner')
  with check (operator_id = public.current_operator_id() and public.current_role_name() = 'owner');
create policy exports_select on public.export_jobs for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy exports_insert on public.export_jobs for insert to authenticated
  with check (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff'));
create policy audit_select on public.audit_logs for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() = 'owner') or public.is_platform_staff());

-- PulseNet billing
create policy subplans_select on public.subscription_plans for select to authenticated using (active or public.is_platform_staff());
create policy subplans_write on public.subscription_plans for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy subs_select on public.subscriptions for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() in ('owner', 'staff')) or public.is_platform_staff());
create policy subs_write on public.subscriptions for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy invoices_select on public.invoices for select to authenticated using (
  (operator_id = public.current_operator_id() and public.current_role_name() = 'owner') or public.is_platform_staff());
create policy invoices_write on public.invoices for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

-- Grants. The public (anonymous) role gets nothing except the customer-page config function.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
-- Supabase gives new functions to the API roles by default, so remove that first, then grant back only what is needed.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.current_operator_id(), public.current_role_name(), public.is_platform_staff(),
  public.is_super_admin(), public.agent_batch_ids() to authenticated;
grant execute on function public.create_router(text, text, text), public.get_router_secret(uuid),
  public.set_router_address(uuid, inet), public.generate_voucher_batch(uuid, integer, text, text) to authenticated;
grant execute on function public.portal_config(uuid) to anon, authenticated;
grant execute on function public.expire_vouchers(), public.sync_accounting() to service_role;
