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
