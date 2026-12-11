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
