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
