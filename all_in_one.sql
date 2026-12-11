
-- ===== 0001_core.sql =====

-- PulseNet schema 1/5: types, tenants, accounts, helper functions.
-- Run the files in order in the Supabase SQL editor (or with the Supabase CLI).

create type public.user_role as enum ('super_admin', 'support', 'owner', 'staff', 'agent');
create type public.operator_status as enum ('active', 'suspended');
create type public.profile_status as enum ('active', 'invited', 'disabled');
create type public.router_status as enum ('online', 'offline');
create type public.plan_unit as enum ('hours', 'days');
create type public.voucher_status as enum ('unused', 'active', 'used', 'disabled', 'expired');
create type public.customer_status as enum ('online', 'offline', 'blocked');
create type public.payment_status as enum ('pending', 'successful', 'failed');
create type public.payment_method as enum ('card', 'transfer', 'ussd');
create type public.gateway_provider as enum ('paystack', 'flutterwave');
create type public.subscription_status as enum ('trial', 'active', 'past_due', 'cancelled');
create type public.invoice_status as enum ('open', 'paid', 'void');

create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- The tenant: one row per hotspot business.
create table public.operators (
  id uuid primary key default gen_random_uuid(),
  business_name text not null default '',
  email text not null default '',
  phone text not null default '',
  country text not null default 'Nigeria',
  currency text not null default 'NGN',
  timezone text not null default 'Africa/Lagos',
  address text not null default '',
  status public.operator_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger operators_updated before update on public.operators for each row execute function public.set_updated_at();

-- One profile per login (auth.users). Platform staff have no operator.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  operator_id uuid references public.operators(id) on delete cascade,
  role public.user_role not null,
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  status public.profile_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_role_scope check (
    (role in ('super_admin', 'support') and operator_id is null) or
    (role in ('owner', 'staff', 'agent') and operator_id is not null))
);
create index profiles_operator_idx on public.profiles (operator_id);
create unique index profiles_email_idx on public.profiles (lower(email)) where email <> '';
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

-- Pre-approved accounts. A new sign-up whose email matches an open invite gets the invited role
-- (this is how platform staff and operator team members are created). Everyone else becomes a new operator owner.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid references public.operators(id) on delete cascade,
  email text not null,
  role public.user_role not null,
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint invites_role_scope check (
    (role = 'support' and operator_id is null) or
    (role = 'super_admin' and operator_id is null and accepted_at is not null) or
    (role in ('owner', 'staff', 'agent') and operator_id is not null))
);
create unique index invites_open_email_idx on public.invites (lower(email)) where accepted_at is null;

-- Who is calling? These read the profile of the signed-in user (always current, no stale tokens).
create function public.current_operator_id() returns uuid language sql stable security definer set search_path = public as $$
  select p.operator_id from public.profiles p
  left join public.operators o on o.id = p.operator_id
  where p.id = auth.uid() and p.status = 'active' and (p.operator_id is null or o.status = 'active')
$$;
create function public.current_role_name() returns public.user_role language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p
  left join public.operators o on o.id = p.operator_id
  where p.id = auth.uid() and p.status = 'active' and (p.operator_id is null or o.status = 'active')
$$;
create function public.is_platform_staff() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() in ('super_admin', 'support'), false)
$$;
create function public.is_super_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() = 'super_admin', false)
$$;

-- Signup hook. Supabase Auth owns password storage and validation; only password-backed
-- email accounts may receive an application profile. Roles are never read from metadata.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare inv public.invites; op uuid; meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce(new.encrypted_password, '') = '' then
    raise exception 'PulseNet accounts must use email and password authentication';
  end if;
  select * into inv from public.invites where lower(email) = lower(new.email) and accepted_at is null limit 1;
  if found then
    if inv.role = 'super_admin' then
      raise exception 'Super admins must be provisioned by a trusted administrator, not an email invite';
    end if;
    insert into public.profiles (id, operator_id, role, full_name, email, phone)
    values (new.id, inv.operator_id, inv.role, coalesce(meta->>'full_name', ''), new.email, coalesce(meta->>'phone', ''));
    update public.invites set accepted_at = now() where id = inv.id;
  else
    insert into public.operators (business_name, email, phone)
    values (coalesce(meta->>'business_name', ''), new.email, coalesce(meta->>'phone', '')) returning id into op;
    insert into public.profiles (id, operator_id, role, full_name, email, phone)
    values (new.id, op, 'owner', coalesce(meta->>'full_name', ''), new.email, coalesce(meta->>'phone', ''));
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Only super admins (or trusted server/SQL sessions with no signed-in user) may change roles, scope or status.
create function public.guard_profile_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_super_admin()
     and (new.role <> old.role or new.operator_id is distinct from old.operator_id or new.status <> old.status or new.id <> old.id) then
    raise exception 'Not allowed to change role, operator or status' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_change();

create function public.guard_operator_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_super_admin() and new.status <> old.status then
    raise exception 'Only a super admin can change an operator status' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger operators_guard before update on public.operators for each row execute function public.guard_operator_change();


-- ===== 0002_business.sql =====

-- PulseNet schema 2/5: business tables. Money is stored as whole kobo (integer).
-- Every operator-owned table has operator_id. Row-level security is added in file 0005.

create table public.routers (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  site text not null default '',
  brand text not null default 'MikroTik',
  nas_identifier text not null unique default ('pn-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  public_ip inet,
  status public.router_status not null default 'offline',
  users_online integer not null default 0 check (users_online >= 0),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index routers_operator_idx on public.routers (operator_id);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  price_kobo bigint not null check (price_kobo >= 0),
  duration_value integer not null check (duration_value > 0),
  duration_unit public.plan_unit not null,
  speed_mbps integer not null check (speed_mbps > 0),
  data_cap_gb numeric check (data_cap_gb is null or data_cap_gb > 0),
  devices integer not null default 1 check (devices >= 1),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plans_operator_idx on public.plans (operator_id);

create table public.voucher_batches (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  name text not null,
  quantity integer not null check (quantity between 1 and 500),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index voucher_batches_operator_idx on public.voucher_batches (operator_id, created_at desc);

-- code is unique across ALL operators because it is the RADIUS user name.
create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  batch_id uuid not null references public.voucher_batches(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  code text not null unique check (length(code) between 4 and 40),
  status public.voucher_status not null default 'unused',
  expires_at timestamptz,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);
create index vouchers_operator_status_idx on public.vouchers (operator_id, status);
create index vouchers_batch_idx on public.vouchers (batch_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  email text not null default '',
  status public.customer_status not null default 'offline',
  data_mb numeric not null default 0,
  total_spent_kobo bigint not null default 0,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_operator_idx on public.customers (operator_id);
create unique index customers_phone_idx on public.customers (operator_id, phone) where phone <> '';

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  mac_address text not null,
  last_ip inet,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (operator_id, mac_address)
);

-- Filled from RADIUS accounting (radius.radacct) by public.sync_accounting().
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  router_id uuid references public.routers(id) on delete set null,
  voucher_id uuid references public.vouchers(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  mac_address text,
  ip inet,
  started_at timestamptz not null,
  stopped_at timestamptz,
  bytes_down bigint not null default 0,
  bytes_up bigint not null default 0,
  terminate_cause text,
  acct_unique_id text unique
);
create index sessions_operator_started_idx on public.sessions (operator_id, started_at desc);
create index sessions_open_idx on public.sessions (operator_id) where stopped_at is null;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  plan_id uuid references public.plans(id) on delete set null,
  voucher_id uuid references public.vouchers(id) on delete set null,
  reference text not null unique,
  gateway public.gateway_provider not null,
  amount_kobo bigint not null check (amount_kobo >= 0),
  fee_kobo bigint not null default 0 check (fee_kobo >= 0),
  method public.payment_method,
  status public.payment_status not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index payments_operator_created_idx on public.payments (operator_id, created_at desc);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  profile_id uuid unique references public.profiles(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  phone text not null default '',
  email text not null default '',
  area text not null default '',
  commission_percent numeric(5,2) not null default 0 check (commission_percent between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agents_operator_idx on public.agents (operator_id);

create table public.agent_batches (
  agent_id uuid not null references public.agents(id) on delete cascade,
  batch_id uuid not null references public.voucher_batches(id) on delete cascade,
  primary key (agent_id, batch_id)
);

create table public.agent_payouts (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  note text not null default '',
  paid_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);

-- One row per operator. Defaults match the front-end test build.
create table public.operator_settings (
  operator_id uuid primary key references public.operators(id) on delete cascade,
  branding jsonb not null default '{"logoPath":null,"faviconPath":null,"businessName":"","primary":"#3b50c8","accent":"#8ea0ff","title":"","message":"","button":"Connect","support":""}',
  notifications jsonb not null default '{"router_offline":{"email":true,"sms":true,"app":true},"router_online":{"email":false,"sms":false,"app":true},"low_stock":{"email":true,"sms":false,"app":true},"payment_ok":{"email":true,"sms":false,"app":true},"payment_fail":{"email":true,"sms":true,"app":true},"commission":{"email":true,"sms":false,"app":false},"daily":{"email":true,"sms":false,"app":false}}',
  gateway jsonb not null default '{"provider":"paystack","live":false,"publicKey":"","card":true,"transfer":true,"ussd":false,"customerPaysFee":false,"bank":"","accountNumber":"","accountName":""}',
  router_defaults jsonb not null default '{"accountingMinutes":5,"idleMinutes":10,"devices":1,"dns1":"8.8.8.8","dns2":"1.1.1.1","rememberDevices":false,"freeSites":[]}',
  voucher_format jsonb not null default '{"length":8,"group":4,"prefix":"","separator":"dash","charset":"safe","caseMode":"upper","expiryDays":null,"startFrom":"first-login"}',
  updated_at timestamptz not null default now()
);
create trigger operator_settings_updated before update on public.operator_settings for each row execute function public.set_updated_at();

-- Secret keys. No client can read this table (no policies). Server-side only. Encrypt the value before storing.
create table public.gateway_credentials (
  operator_id uuid primary key references public.operators(id) on delete cascade,
  provider public.gateway_provider not null,
  public_key text not null default '',
  secret_key_encrypted text not null default '',
  live boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.notification_recipients (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  type text not null check (type in ('email', 'sms')),
  value text not null check (length(trim(value)) > 0),
  created_at timestamptz not null default now()
);
create index notification_recipients_operator_idx on public.notification_recipients (operator_id);

create table public.export_jobs (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  dataset text not null,
  format text not null check (format in ('CSV', 'JSON')),
  date_from date,
  date_to date,
  row_count integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  operator_id uuid references public.operators(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_operator_idx on public.audit_logs (operator_id, created_at desc);

-- What operators pay PulseNet.
create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  price_kobo bigint not null check (price_kobo >= 0),
  routers_limit integer check (routers_limit is null or routers_limit >= 1),
  customers_limit integer check (customers_limit is null or customers_limit >= 1),
  sms_credits integer not null default 0 check (sms_credits >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.subscriptions (
  operator_id uuid primary key references public.operators(id) on delete cascade,
  plan_id uuid references public.subscription_plans(id) on delete set null,
  status public.subscription_status not null default 'trial',
  renews_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators(id) on delete cascade,
  number text not null unique,
  amount_kobo bigint not null check (amount_kobo >= 0),
  status public.invoice_status not null default 'open',
  issued_at timestamptz not null default now(),
  paid_at timestamptz
);
create index invoices_operator_idx on public.invoices (operator_id, issued_at desc);

-- updated_at triggers
create trigger routers_updated before update on public.routers for each row execute function public.set_updated_at();
create trigger plans_updated before update on public.plans for each row execute function public.set_updated_at();
create trigger customers_updated before update on public.customers for each row execute function public.set_updated_at();
create trigger agents_updated before update on public.agents for each row execute function public.set_updated_at();

-- A new operator automatically gets settings and a trial subscription.
create function public.init_operator() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.operator_settings (operator_id) values (new.id);
  insert into public.subscriptions (operator_id) values (new.id);
  return new;
end $$;
create trigger operators_init after insert on public.operators for each row execute function public.init_operator();


-- ===== 0003_radius.sql =====

-- PulseNet schema 3/5: the FreeRADIUS "empty shell".
-- These are the standard FreeRADIUS 3.x PostgreSQL tables, kept in their own schema.
-- Nothing reads them until FreeRADIUS is installed and pointed at this database.
-- If your FreeRADIUS version ships a different schema.sql, compare and adjust before connecting it.

create schema if not exists radius;

create table radius.radcheck (
  id serial primary key,
  username text not null default '',
  attribute text not null default '',
  op varchar(2) not null default '==',
  value text not null default ''
);
create index radcheck_username_idx on radius.radcheck (username, attribute);

create table radius.radreply (
  id serial primary key,
  username text not null default '',
  attribute text not null default '',
  op varchar(2) not null default '=',
  value text not null default ''
);
create index radreply_username_idx on radius.radreply (username, attribute);

create table radius.radgroupcheck (
  id serial primary key,
  groupname text not null default '',
  attribute text not null default '',
  op varchar(2) not null default '==',
  value text not null default ''
);
create index radgroupcheck_groupname_idx on radius.radgroupcheck (groupname, attribute);

create table radius.radgroupreply (
  id serial primary key,
  groupname text not null default '',
  attribute text not null default '',
  op varchar(2) not null default '=',
  value text not null default ''
);
create index radgroupreply_groupname_idx on radius.radgroupreply (groupname, attribute);

create table radius.radusergroup (
  id serial primary key,
  username text not null default '',
  groupname text not null default '',
  priority integer not null default 0
);
create index radusergroup_username_idx on radius.radusergroup (username);

create table radius.radacct (
  radacctid bigserial primary key,
  acctsessionid text not null,
  acctuniqueid text not null unique,
  username text,
  realm text,
  nasipaddress inet not null,
  nasportid text,
  nasporttype text,
  acctstarttime timestamptz,
  acctupdatetime timestamptz,
  acctstoptime timestamptz,
  acctinterval bigint,
  acctsessiontime bigint,
  acctauthentic text,
  connectinfo_start text,
  connectinfo_stop text,
  acctinputoctets bigint,
  acctoutputoctets bigint,
  calledstationid text,
  callingstationid text,
  acctterminatecause text,
  servicetype text,
  framedprotocol text,
  framedipaddress inet,
  framedipv6address inet,
  framedipv6prefix inet,
  framedinterfaceid text,
  delegatedipv6prefix inet,
  class text
);
create index radacct_active_idx on radius.radacct (acctuniqueid) where acctstoptime is null;
create index radacct_start_idx on radius.radacct (acctstarttime, username);
create index radacct_stop_idx on radius.radacct (acctstoptime);
create index radacct_nas_idx on radius.radacct (nasipaddress);
create index radacct_username_idx on radius.radacct (username);

create table radius.radpostauth (
  id bigserial primary key,
  username text not null,
  pass text,
  reply text,
  calledstationid text,
  callingstationid text,
  authdate timestamptz not null default now(),
  class text
);

-- Routers as RADIUS clients. router_id links each client to a PulseNet router.
-- nasname starts as a placeholder that matches nothing. Set the real address (stable VPN address)
-- with public.set_router_address() when the router is connected.
create table radius.nas (
  id serial primary key,
  nasname text not null,
  shortname text not null,
  type text not null default 'other',
  ports integer,
  secret text not null,
  server text,
  community text,
  description text,
  router_id uuid unique references public.routers(id) on delete cascade
);
create index nas_nasname_idx on radius.nas (nasname);

-- The database login FreeRADIUS will use. Set its password yourself, never in a file you share:
--   alter role freeradius with password '<a long random password>';
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'freeradius') then create role freeradius login; end if;
end $$;
alter role freeradius set search_path = radius;

revoke all on schema radius from public;
grant usage on schema radius to freeradius;
grant select on radius.radcheck, radius.radreply, radius.radgroupcheck, radius.radgroupreply, radius.radusergroup, radius.nas to freeradius;
grant select, insert, update on radius.radacct to freeradius;
grant insert on radius.radpostauth to freeradius;
grant usage, select on all sequences in schema radius to freeradius;
-- The Supabase API roles must never touch this schema.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on schema radius from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on schema radius from authenticated; end if;
end $$;

-- ---------- Router <-> RADIUS client ----------
-- Routers are created ONLY through this function, which also creates the RADIUS client and the secret.
create function public.create_router(p_name text, p_site text default '', p_brand text default 'MikroTik')
returns table (o_id uuid, o_nas_identifier text, o_secret text)
language plpgsql security definer set search_path = public, radius as $$
declare op uuid := public.current_operator_id(); r public.routers; s text;
begin
  if op is null or public.current_role_name() not in ('owner', 'staff') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Router name is required'; end if;
  insert into public.routers (operator_id, name, site, brand)
  values (op, trim(p_name), coalesce(p_site, ''), coalesce(nullif(p_brand, ''), 'MikroTik')) returning * into r;
  s := substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 24);
  insert into radius.nas (nasname, shortname, secret, description, router_id)
  values ('pending-' || substr(r.id::text, 1, 8), r.nas_identifier, s, r.name, r.id);
  insert into public.audit_logs (operator_id, user_id, action, details) values (op, auth.uid(), 'router.create', jsonb_build_object('router_id', r.id));
  return query select r.id, r.nas_identifier, s;
end $$;

-- Lets an owner or staff member see the setup script again.
create function public.get_router_secret(p_router uuid) returns text
language plpgsql stable security definer set search_path = public, radius as $$
declare s text;
begin
  if public.current_role_name() not in ('owner', 'staff') then raise exception 'Not allowed' using errcode = '42501'; end if;
  select n.secret into s from radius.nas n join public.routers r on r.id = n.router_id
  where r.id = p_router and r.operator_id = public.current_operator_id();
  return s;
end $$;

-- Sets the address RADIUS will recognise the router by (use the stable VPN address).
create function public.set_router_address(p_router uuid, p_ip inet) returns void
language plpgsql security definer set search_path = public, radius as $$
begin
  if public.current_role_name() not in ('owner', 'staff', 'super_admin') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.routers set public_ip = p_ip
  where id = p_router and (operator_id = public.current_operator_id() or public.is_super_admin());
  if not found then raise exception 'Router not found'; end if;
  update radius.nas set nasname = host(p_ip) where router_id = p_router;
end $$;

-- ---------- Voucher <-> RADIUS rows ----------
-- Mapping (confirm each attribute against FreeRADIUS and a real MikroTik during the router test):
--   code -> Cleartext-Password; duration -> Session-Timeout; speed -> Mikrotik-Rate-Limit;
--   data cap -> Mikrotik-Total-Limit; devices -> Simultaneous-Use; expiry -> Expiration;
--   router defaults -> Idle-Timeout and Acct-Interim-Interval.
create function radius.sync_voucher(p_voucher uuid) returns void
language plpgsql security definer set search_path = public, radius as $$
declare v public.vouchers; p public.plans; rd jsonb; vf jsonb; secs bigint; exp timestamptz; idle int; interim int;
begin
  select * into v from public.vouchers where id = p_voucher;
  if not found then return; end if;
  delete from radius.radcheck where username = v.code;
  delete from radius.radreply where username = v.code;
  if v.status not in ('unused', 'active') then return; end if;
  select * into p from public.plans where id = v.plan_id;
  select router_defaults, voucher_format into rd, vf from public.operator_settings where operator_id = v.operator_id;
  secs := case p.duration_unit when 'hours' then p.duration_value::bigint * 3600 else p.duration_value::bigint * 86400 end;
  idle := coalesce((rd->>'idleMinutes')::int, 10) * 60;
  interim := coalesce((rd->>'accountingMinutes')::int, 5) * 60;
  insert into radius.radcheck (username, attribute, op, value) values
    (v.code, 'Cleartext-Password', ':=', v.code),
    (v.code, 'Simultaneous-Use', ':=', p.devices::text);
  if coalesce(vf->>'startFrom', 'first-login') = 'generation' then
    exp := v.created_at + (secs || ' seconds')::interval;
  else
    exp := v.expires_at;
  end if;
  if exp is not null then
    insert into radius.radcheck (username, attribute, op, value)
    values (v.code, 'Expiration', ':=', to_char(exp at time zone 'UTC', 'Mon DD YYYY HH24:MI:SS'));
  end if;
  if coalesce(vf->>'startFrom', 'first-login') <> 'generation' then
    insert into radius.radreply (username, attribute, op, value) values (v.code, 'Session-Timeout', ':=', secs::text);
  end if;
  insert into radius.radreply (username, attribute, op, value) values
    (v.code, 'Mikrotik-Rate-Limit', ':=', p.speed_mbps || 'M/' || p.speed_mbps || 'M'),
    (v.code, 'Idle-Timeout', ':=', idle::text),
    (v.code, 'Acct-Interim-Interval', ':=', interim::text);
  if p.data_cap_gb is not null then
    insert into radius.radreply (username, attribute, op, value)
    values (v.code, 'Mikrotik-Total-Limit', ':=', floor(p.data_cap_gb * 1073741824)::bigint::text);
  end if;
end $$;

create function radius.on_voucher_change() returns trigger language plpgsql security definer set search_path = public, radius as $$
begin
  if tg_op = 'DELETE' then
    delete from radius.radcheck where username = old.code;
    delete from radius.radreply where username = old.code;
    return old;
  end if;
  perform radius.sync_voucher(new.id);
  return new;
end $$;
create trigger vouchers_radius_ins after insert on public.vouchers for each row execute function radius.on_voucher_change();
create trigger vouchers_radius_upd after update of status, plan_id, expires_at on public.vouchers for each row execute function radius.on_voucher_change();
create trigger vouchers_radius_del after delete on public.vouchers for each row execute function radius.on_voucher_change();

-- When a plan's rules change, refresh the RADIUS rows of its unused and active vouchers.
create function radius.on_plan_change() returns trigger language plpgsql security definer set search_path = public, radius as $$
declare vid uuid;
begin
  for vid in select id from public.vouchers where plan_id = new.id and status in ('unused', 'active') loop
    perform radius.sync_voucher(vid);
  end loop;
  return new;
end $$;
create trigger plans_radius_upd after update of duration_value, duration_unit, speed_mbps, data_cap_gb, devices on public.plans
  for each row execute function radius.on_plan_change();

revoke all on function radius.sync_voucher(uuid), radius.on_voucher_change(), radius.on_plan_change() from public;


-- ===== 0004_functions.sql =====

-- PulseNet schema 4/5: business functions (voucher batches, expiry, accounting import, portal config).

-- Cryptographically random characters, without modulo bias.
create function public.random_chars(p_len integer, p_chars text) returns text language plpgsql volatile as $$
declare res text := ''; b bytea; i integer; v integer; lim integer := (256 / length(p_chars)) * length(p_chars);
begin
  while length(res) < p_len loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    for i in 0..15 loop
      v := get_byte(b, i);
      if v < lim then res := res || substr(p_chars, (v % length(p_chars)) + 1, 1); end if;
      exit when length(res) >= p_len;
    end loop;
  end loop;
  return res;
end $$;

-- Generates a batch of vouchers using the operator's Voucher code format settings.
-- The RADIUS rows are written by triggers in the same transaction.
create function public.generate_voucher_batch(p_plan uuid, p_quantity integer, p_prefix text default '', p_name text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  op uuid := public.current_operator_id(); vf jsonb; plan_row public.plans; v_batch uuid;
  len integer; grp integer; sep text; chars text; pre text; v_code text; v_raw text; made integer := 0; tries integer := 0;
  exp_days integer; exp_at timestamptz; lower_case boolean; bname text;
begin
  if op is null or public.current_role_name() not in ('owner', 'staff') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 500 then raise exception 'Quantity must be 1 to 500'; end if;
  select * into plan_row from public.plans where id = p_plan and operator_id = op;
  if not found then raise exception 'Plan not found'; end if;
  select voucher_format into vf from public.operator_settings where operator_id = op;
  len := coalesce((vf->>'length')::int, 8);
  grp := coalesce((vf->>'group')::int, 4);
  sep := case coalesce(vf->>'separator', 'dash') when 'dash' then '-' else '' end;
  chars := case coalesce(vf->>'charset', 'safe')
    when 'numbers' then '0123456789' when 'letters' then 'ABCDEFGHJKLMNPQRSTUVWXYZ' else 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' end;
  lower_case := coalesce(vf->>'caseMode', 'upper') = 'lower';
  pre := upper(regexp_replace(coalesce(nullif(p_prefix, ''), vf->>'prefix', ''), '[^A-Za-z0-9]', '', 'g'));
  pre := left(pre, 4);
  exp_days := nullif(vf->>'expiryDays', '')::int;
  exp_at := case when exp_days is not null then now() + (exp_days || ' days')::interval end;
  bname := coalesce(nullif(trim(p_name), ''), 'Batch ' || ((select count(*) from public.voucher_batches where operator_id = op) + 1));
  insert into public.voucher_batches (operator_id, plan_id, name, quantity, created_by)
  values (op, p_plan, bname, p_quantity, auth.uid()) returning id into v_batch;
  while made < p_quantity and tries < p_quantity * 50 + 200 loop
    tries := tries + 1;
    v_raw := public.random_chars(len, chars);
    v_code := case when grp > 0 and grp < len
      then (select string_agg(substr(v_raw, g, grp), sep order by g) from generate_series(1, len, grp) g)
      else v_raw end;
    if pre <> '' then v_code := pre || sep || v_code; end if;
    if lower_case then v_code := lower(v_code); end if;
    insert into public.vouchers (operator_id, batch_id, plan_id, code, expires_at)
    values (op, v_batch, p_plan, v_code, exp_at) on conflict (code) do nothing;
    if found then made := made + 1; end if;
  end loop;
  update public.voucher_batches set quantity = made where id = v_batch;
  insert into public.audit_logs (operator_id, user_id, action, details)
  values (op, auth.uid(), 'vouchers.generate', jsonb_build_object('batch_id', v_batch, 'quantity', made));
  return v_batch;
end $$;

-- Marks unused vouchers past their expiry as expired (this also removes their RADIUS rows).
create function public.expire_vouchers() returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.vouchers set status = 'expired' where status = 'unused' and expires_at is not null and expires_at < now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Copies RADIUS accounting into sessions, devices, voucher status and router status.
-- Run every minute once routers are connected. Termination causes should be checked against real router logs.
create function public.sync_accounting() returns integer language plpgsql security definer set search_path = public, radius as $$
declare n integer := 0;
begin
  insert into public.devices (operator_id, mac_address, last_ip, last_seen_at)
  select distinct on (v.operator_id, a.callingstationid) v.operator_id, a.callingstationid, a.framedipaddress, coalesce(a.acctupdatetime, a.acctstarttime)
  from radius.radacct a
  join public.vouchers v on v.code = a.username
  where a.callingstationid is not null and a.callingstationid <> ''
  order by v.operator_id, a.callingstationid, coalesce(a.acctupdatetime, a.acctstarttime) desc
  on conflict (operator_id, mac_address) do update set last_ip = excluded.last_ip, last_seen_at = excluded.last_seen_at;

  insert into public.sessions (operator_id, router_id, voucher_id, mac_address, ip, started_at, stopped_at, bytes_down, bytes_up, terminate_cause, acct_unique_id)
  select v.operator_id, r.id, v.id, a.callingstationid, a.framedipaddress, coalesce(a.acctstarttime, now()), a.acctstoptime,
         coalesce(a.acctoutputoctets, 0), coalesce(a.acctinputoctets, 0), a.acctterminatecause, a.acctuniqueid
  from radius.radacct a
  join public.vouchers v on v.code = a.username
  join radius.nas nn on nn.nasname = host(a.nasipaddress)
  join public.routers r on r.id = nn.router_id and r.operator_id = v.operator_id
  on conflict (acct_unique_id) do update set
    stopped_at = excluded.stopped_at, bytes_down = excluded.bytes_down, bytes_up = excluded.bytes_up,
    terminate_cause = excluded.terminate_cause, ip = excluded.ip;
  get diagnostics n = row_count;

  update public.vouchers v set status = 'active', redeemed_at = coalesce(v.redeemed_at, now())
  where v.status = 'unused' and exists (select 1 from public.sessions s where s.voucher_id = v.id);
  update public.vouchers v set status = 'used'
  where v.status = 'active' and exists (select 1 from public.sessions s where s.voucher_id = v.id and s.stopped_at is not null and s.terminate_cause = 'Session-Timeout');

  update public.routers r set
    last_seen_at = x.seen,
    status = case when x.seen > now() - interval '10 minutes' then 'online'::public.router_status else 'offline'::public.router_status end,
    users_online = (select count(*) from public.sessions s where s.router_id = r.id and s.stopped_at is null)
  from (select nn.router_id, max(coalesce(a.acctupdatetime, a.acctstarttime)) seen
        from radius.radacct a join radius.nas nn on nn.nasname = host(a.nasipaddress) where nn.router_id is not null group by nn.router_id) x
  where r.id = x.router_id;
  return n;
end $$;

-- Public, read-only data for the customer login page: branding and active plans for one router.
create function public.portal_config(p_router uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'branding', s.branding,
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_kobo', p.price_kobo,
        'duration_value', p.duration_value, 'duration_unit', p.duration_unit, 'speed_mbps', p.speed_mbps, 'data_cap_gb', p.data_cap_gb) order by p.price_kobo)
      from public.plans p where p.operator_id = r.operator_id and p.active), '[]'::jsonb))
  from public.routers r
  join public.operators o on o.id = r.operator_id and o.status = 'active'
  join public.operator_settings s on s.operator_id = r.operator_id
  where r.id = p_router
$$;

revoke all on function public.random_chars(integer, text), public.generate_voucher_batch(uuid, integer, text, text),
  public.expire_vouchers(), public.sync_accounting(), public.create_router(text, text, text),
  public.get_router_secret(uuid), public.set_router_address(uuid, inet), public.portal_config(uuid) from public;


-- ===== 0005_security.sql =====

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


-- ===== 0006_auth_password_admin_hardening.sql =====

-- Apply this migration to an existing installation to require password-backed
-- email accounts and prevent an email-only invite from granting super_admin.
-- Remove unused legacy super-admin invites; they had no password-bound account.
delete from public.invites where role = 'super_admin' and accepted_at is null;

alter table public.invites drop constraint if exists invites_role_scope;
alter table public.invites add constraint invites_role_scope check (
  (role = 'support' and operator_id is null) or
  (role = 'super_admin' and operator_id is null and accepted_at is not null) or
  (role in ('owner', 'staff', 'agent') and operator_id is not null)
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  inv public.invites;
  op uuid;
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce(new.encrypted_password, '') = '' then
    raise exception 'PulseNet accounts must use email and password authentication';
  end if;

  select * into inv from public.invites
  where lower(email) = lower(new.email) and accepted_at is null limit 1;

  if found then
    if inv.role = 'super_admin' then
      raise exception 'Super admins must be provisioned by a trusted administrator, not an email invite';
    end if;
    insert into public.profiles (id, operator_id, role, full_name, email, phone)
    values (new.id, inv.operator_id, inv.role, coalesce(meta->>'full_name', ''), new.email, coalesce(meta->>'phone', ''));
    update public.invites set accepted_at = now() where id = inv.id;
  else
    insert into public.operators (business_name, email, phone)
    values (coalesce(meta->>'business_name', ''), new.email, coalesce(meta->>'phone', '')) returning id into op;
    insert into public.profiles (id, operator_id, role, full_name, email, phone)
    values (new.id, op, 'owner', coalesce(meta->>'full_name', ''), new.email, coalesce(meta->>'phone', ''));
  end if;
  return new;
end $$;

