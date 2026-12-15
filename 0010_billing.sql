-- PulseNet 0010: subscriptions and billing for businesses using PulseNet.
-- Run after 0009. Safe to run again.
--
-- What it adds
--   * PulseNet's plans (Starter, Growth, Pro) with router, team and agent limits.
--   * Billing settings for the PulseNet team: trial length, grace period, optional fee on online sales
--     (0% = off), and bank details businesses pay into until online payment is connected.
--   * Every business gets a free trial (14 days, on the Growth plan) when it signs up; existing
--     businesses without a trial date get one from today.
--   * Limits: adding a router, team member or agent beyond the plan's limit is refused with a clear message.
--   * When a trial ends, or payment is more than the grace period late, the dashboard becomes read-only.
--     The customer Wi-Fi login keeps working, so the business's customers are never cut off.
--   * Businesses choose a plan and get an invoice; the PulseNet team marks it paid when the money arrives.

-- 1. Plans ------------------------------------------------------------------------------
alter table public.subscription_plans
  add column if not exists code text,
  add column if not exists yearly_price_kobo bigint check (yearly_price_kobo is null or yearly_price_kobo >= 0),
  add column if not exists team_limit integer check (team_limit is null or team_limit >= 1),
  add column if not exists agents_limit integer check (agents_limit is null or agents_limit >= 1),
  add column if not exists features text[] not null default '{}',
  add column if not exists sort_order integer not null default 0;
create unique index if not exists subscription_plans_code_key on public.subscription_plans (code);

insert into public.subscription_plans (code, name, price_kobo, yearly_price_kobo, routers_limit, team_limit, agents_limit, customers_limit, sms_credits, features, sort_order)
values
  ('starter', 'Starter',   500000,  5000000,  2,  2,    3, null,   0, array['Vouchers and plans', 'Customer login page', 'Basic reports'], 1),
  ('growth',  'Growth',   1500000, 15000000, 10,  5,   15, null,  50, array['Everything in Starter', 'Online payments on the login page', 'Exports', 'Custom branding', 'Email alerts'], 2),
  ('pro',     'Pro',      3500000, 35000000, 30, 15, null, null, 200, array['Everything in Growth', 'SMS alerts', 'Priority support', 'Advanced reports'], 3)
on conflict (code) do nothing;

-- 2. Billing settings (one row) ------------------------------------------------------------
create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  trial_days integer not null default 14 check (trial_days between 0 and 90),
  grace_days integer not null default 7 check (grace_days between 0 and 60),
  trial_plan_code text not null default 'growth',
  online_fee_percent numeric(5,2) not null default 0 check (online_fee_percent between 0 and 20),
  bank_details text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;
alter table public.platform_settings enable row level security;
drop policy if exists platform_settings_read on public.platform_settings;
create policy platform_settings_read on public.platform_settings for select to authenticated using (true);
drop policy if exists platform_settings_write on public.platform_settings;
create policy platform_settings_write on public.platform_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- 3. Subscription and invoice details ----------------------------------------------------------
alter table public.subscriptions
  add column if not exists cycle text not null default 'monthly' check (cycle in ('monthly', 'yearly')),
  add column if not exists pending_plan_id uuid references public.subscription_plans(id) on delete set null,
  add column if not exists pending_cycle text check (pending_cycle in ('monthly', 'yearly'));
alter table public.invoices
  add column if not exists plan_id uuid references public.subscription_plans(id) on delete set null,
  add column if not exists cycle text check (cycle in ('monthly', 'yearly')),
  add column if not exists method text,
  add column if not exists reference text,
  add column if not exists note text;
create sequence if not exists public.invoice_number_seq;

-- 4. Where a business stands ---------------------------------------------------------------------
-- effective: trial | active | due (late, still within the grace period) | locked
create or replace function public.billing_info(p_operator uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s subscriptions;
  ps platform_settings;
  p subscription_plans;
  eff text;
  grace_end timestamptz;
begin
  select * into ps from platform_settings where id;
  select * into s from subscriptions where operator_id = p_operator;
  if not found then
    return jsonb_build_object('effective', 'trial', 'status', 'trial', 'locked', false);
  end if;
  select * into p from subscription_plans where id = s.plan_id;
  grace_end := s.renews_at + make_interval(days => coalesce(ps.grace_days, 7));
  eff := case
    when s.status = 'cancelled' then 'locked'
    when s.status = 'trial' then case when s.renews_at is null or s.renews_at > now() then 'trial' else 'locked' end
    when s.renews_at is null or s.renews_at > now() then case when s.status = 'past_due' then 'due' else 'active' end
    when grace_end > now() then 'due'
    else 'locked' end;
  return jsonb_build_object(
    'status', s.status, 'effective', eff, 'locked', eff = 'locked',
    'ends_at', s.renews_at, 'grace_ends_at', case when s.status in ('active', 'past_due') then grace_end end,
    'cycle', s.cycle, 'pending_plan_id', s.pending_plan_id, 'pending_cycle', s.pending_cycle,
    'plan', case when p.id is null then null else jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name,
      'price_kobo', p.price_kobo, 'yearly_price_kobo', p.yearly_price_kobo, 'routers_limit', p.routers_limit,
      'team_limit', p.team_limit, 'agents_limit', p.agents_limit) end);
end $$;

create or replace function public.billing_locked(p_operator uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((public.billing_info(p_operator)->>'locked')::boolean, false)
$$;

-- The business's own billing page (owner and staff), or PulseNet staff for any business.
create or replace function public.my_billing()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  op uuid := public.current_operator_id();
  ps platform_settings;
begin
  if op is null or public.current_role_name() not in ('owner', 'staff') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into ps from platform_settings where id;
  return public.billing_info(op) || jsonb_build_object(
    'usage', jsonb_build_object(
      'routers', (select count(*) from routers where operator_id = op),
      'team', (select count(*) from profiles where operator_id = op and role in ('owner', 'staff') and status <> 'disabled')
            + (select count(*) from invites where operator_id = op and role in ('owner', 'staff') and accepted_at is null),
      'agents', (select count(*) from agents where operator_id = op)),
    'trial_days', ps.trial_days, 'grace_days', ps.grace_days, 'bank_details', ps.bank_details);
end $$;

-- 5. Limits and read-only mode -------------------------------------------------------------------
create or replace function public.billing_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  op uuid := (rec->>'operator_id')::uuid;
  info jsonb;
  lim integer;
  used integer;
  plan_name text;
begin
  -- System jobs (router check-ins, voucher expiry), the SQL editor and PulseNet staff are never blocked.
  if auth.uid() is null or op is null or public.is_platform_staff() then
    return coalesce(new, old);
  end if;
  info := public.billing_info(op);
  if (info->>'locked')::boolean then
    raise exception 'Your PulseNet subscription is not active, so changes are paused. Your customers can still log in. Renew in Settings → Billing and subscription.'
      using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    plan_name := coalesce(info->'plan'->>'name', 'current');
    if tg_table_name = 'routers' then
      lim := (info->'plan'->>'routers_limit')::integer;
      select count(*) into used from routers where operator_id = op;
      if lim is not null and used >= lim then
        raise exception 'Your % plan allows % routers. Upgrade in Settings → Billing and subscription to add more.', plan_name, lim using errcode = 'P0001';
      end if;
    elsif tg_table_name = 'agents' then
      lim := (info->'plan'->>'agents_limit')::integer;
      select count(*) into used from agents where operator_id = op;
      if lim is not null and used >= lim then
        raise exception 'Your % plan allows % agents. Upgrade in Settings → Billing and subscription to add more.', plan_name, lim using errcode = 'P0001';
      end if;
    elsif tg_table_name = 'invites' and rec->>'role' in ('owner', 'staff') then
      lim := (info->'plan'->>'team_limit')::integer;
      used := (select count(*) from profiles where operator_id = op and role in ('owner', 'staff') and status <> 'disabled')
            + (select count(*) from invites where operator_id = op and role in ('owner', 'staff') and accepted_at is null);
      if lim is not null and used >= lim then
        raise exception 'Your % plan allows % team logins. Upgrade in Settings → Billing and subscription to invite more.', plan_name, lim using errcode = 'P0001';
      end if;
    end if;
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.billing_guard() from public;

do $$
declare t text;
begin
  foreach t in array array['routers', 'plans', 'voucher_batches', 'agents', 'agent_batches', 'invites', 'operator_settings', 'gateway_credentials', 'notification_recipients'] loop
    execute format('drop trigger if exists billing_guard on public.%I', t);
    execute format('create trigger billing_guard before insert or update or delete on public.%I for each row execute function public.billing_guard()', t);
  end loop;
  execute 'drop trigger if exists billing_guard on public.vouchers';
  execute 'create trigger billing_guard before update of status on public.vouchers for each row execute function public.billing_guard()';
end $$;

-- 6. New businesses start on a free trial ---------------------------------------------------------
create or replace function public.init_operator() returns trigger language plpgsql security definer set search_path = public as $$
declare
  ps platform_settings;
begin
  select * into ps from platform_settings where id;
  insert into public.operator_settings (operator_id) values (new.id) on conflict do nothing;
  insert into public.subscriptions (operator_id, plan_id, status, renews_at)
  values (new.id, (select id from subscription_plans where code = coalesce(ps.trial_plan_code, 'growth')), 'trial',
          now() + make_interval(days => coalesce(ps.trial_days, 14)))
  on conflict (operator_id) do nothing;
  return new;
end $$;

-- Existing businesses with no trial date get one from today.
update public.subscriptions s
   set plan_id = coalesce(s.plan_id, (select id from subscription_plans where code = 'growth')),
       renews_at = now() + make_interval(days => (select trial_days from platform_settings where id)),
       updated_at = now()
 where s.status = 'trial' and s.renews_at is null;
insert into public.subscriptions (operator_id, plan_id, status, renews_at)
select o.id, (select id from subscription_plans where code = 'growth'), 'trial', now() + make_interval(days => (select trial_days from platform_settings where id))
  from operators o where not exists (select 1 from subscriptions s where s.operator_id = o.id);

-- 7. A business chooses a plan: an invoice is created to pay ------------------------------------
create or replace function public.choose_plan(p_plan uuid, p_cycle text default 'monthly')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  op uuid := public.current_operator_id();
  p subscription_plans;
  inv uuid;
begin
  if op is null or public.current_role_name() <> 'owner' then
    raise exception 'Only the business owner can choose a plan.' using errcode = '42501';
  end if;
  if p_cycle not in ('monthly', 'yearly') then raise exception 'Choose monthly or yearly.'; end if;
  select * into p from subscription_plans where id = p_plan and active;
  if not found then raise exception 'That plan is not available.'; end if;
  update invoices set status = 'void', note = coalesce(note, 'Replaced by a new plan choice')
   where operator_id = op and status = 'open';
  insert into invoices (operator_id, number, amount_kobo, plan_id, cycle)
  values (op, 'PN-' || to_char(now() at time zone 'Africa/Lagos', 'YYYY') || '-' || lpad(nextval('invoice_number_seq')::text, 4, '0'),
          case when p_cycle = 'yearly' then coalesce(p.yearly_price_kobo, p.price_kobo * 10) else p.price_kobo end, p.id, p_cycle)
  returning id into inv;
  update subscriptions set pending_plan_id = p.id, pending_cycle = p_cycle, updated_at = now() where operator_id = op;
  insert into audit_logs (operator_id, user_id, action, details)
  values (op, auth.uid(), 'billing.choose_plan', jsonb_build_object('name', p.name, 'cycle', p_cycle));
  return inv;
end $$;

-- 8. PulseNet team actions (super admin) -----------------------------------------------------------
create or replace function public.admin_mark_invoice_paid(p_invoice uuid, p_method text default 'transfer', p_reference text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  i invoices;
  s subscriptions;
  start_at timestamptz;
begin
  if not public.is_super_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into i from invoices where id = p_invoice for update;
  if not found or i.status <> 'open' then raise exception 'This invoice is not open.'; end if;
  select * into s from subscriptions where operator_id = i.operator_id for update;
  -- A paying business keeps any time it has left; a trial or late payment starts from today.
  start_at := case when s.status = 'active' and s.renews_at > now() then s.renews_at else now() end;
  update invoices set status = 'paid', paid_at = now(), method = left(coalesce(p_method, 'transfer'), 20), reference = left(p_reference, 80) where id = i.id;
  update subscriptions set
    plan_id = coalesce(i.plan_id, s.plan_id), cycle = coalesce(i.cycle, s.cycle), status = 'active',
    renews_at = start_at + case when coalesce(i.cycle, s.cycle) = 'yearly' then interval '1 year' else interval '1 month' end,
    pending_plan_id = null, pending_cycle = null, updated_at = now()
  where operator_id = i.operator_id;
  insert into audit_logs (operator_id, user_id, action, details)
  values (i.operator_id, auth.uid(), 'billing.invoice_paid', jsonb_build_object('name', i.number, 'amount_kobo', i.amount_kobo));
end $$;

create or replace function public.admin_void_invoice(p_invoice uuid)
returns void language plpgsql security definer set search_path = public as $$
declare i invoices;
begin
  if not public.is_super_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update invoices set status = 'void' where id = p_invoice and status = 'open' returning * into i;
  if not found then raise exception 'This invoice is not open.'; end if;
  insert into audit_logs (operator_id, user_id, action, details) values (i.operator_id, auth.uid(), 'billing.invoice_void', jsonb_build_object('name', i.number));
end $$;

create or replace function public.admin_extend_subscription(p_operator uuid, p_days integer)
returns void language plpgsql security definer set search_path = public as $$
declare s subscriptions;
begin
  if not public.is_super_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_days not between 1 and 365 then raise exception 'Choose between 1 and 365 days.'; end if;
  update subscriptions set
    renews_at = greatest(coalesce(renews_at, now()), now()) + make_interval(days => p_days),
    status = case when status = 'trial' then 'trial'::subscription_status else 'active'::subscription_status end,
    updated_at = now()
  where operator_id = p_operator returning * into s;
  if not found then raise exception 'Business not found.'; end if;
  insert into audit_logs (operator_id, user_id, action, details)
  values (p_operator, auth.uid(), case when s.status = 'trial' then 'billing.trial_extended' else 'billing.extended' end, jsonb_build_object('days', p_days));
end $$;

create or replace function public.admin_set_subscription(p_operator uuid, p_plan uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare p subscription_plans;
begin
  if not public.is_super_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_status not in ('trial', 'active', 'past_due', 'cancelled') then raise exception 'Unknown status.'; end if;
  select * into p from subscription_plans where id = p_plan;
  if not found then raise exception 'Plan not found.'; end if;
  update subscriptions set plan_id = p.id, status = p_status::subscription_status,
    renews_at = case when p_status in ('trial', 'active') and (renews_at is null or renews_at < now()) then now() + interval '1 month' else renews_at end,
    updated_at = now()
  where operator_id = p_operator;
  if not found then raise exception 'Business not found.'; end if;
  insert into audit_logs (operator_id, user_id, action, details)
  values (p_operator, auth.uid(), 'billing.plan_set', jsonb_build_object('name', p.name, 'status', p_status));
end $$;

revoke all on function public.billing_info(uuid), public.billing_locked(uuid) from public;
revoke all on function public.my_billing(), public.choose_plan(uuid, text), public.admin_mark_invoice_paid(uuid, text, text),
  public.admin_void_invoice(uuid), public.admin_extend_subscription(uuid, integer), public.admin_set_subscription(uuid, uuid, text) from public;
grant execute on function public.my_billing(), public.choose_plan(uuid, text), public.admin_mark_invoice_paid(uuid, text, text),
  public.admin_void_invoice(uuid), public.admin_extend_subscription(uuid, integer), public.admin_set_subscription(uuid, uuid, text) to authenticated;
