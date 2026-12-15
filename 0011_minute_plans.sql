-- PulseNet 0011: plans counted in minutes (for example a 30-minute cafe plan).
-- Run after 0010. Safe to run again.
-- Supabase runs this file in one go; if it says the new value "must be committed", run the first
-- statement on its own, then the rest.

alter type public.plan_unit add value if not exists 'minutes' before 'hours';

-- Router logins: a plan's length in minutes becomes the session time in seconds.
create or replace function radius.sync_voucher(p_voucher uuid) returns void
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
  secs := case p.duration_unit::text when 'minutes' then p.duration_value::bigint * 60 when 'hours' then p.duration_value::bigint * 3600 else p.duration_value::bigint * 86400 end;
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

revoke all on function radius.sync_voucher(uuid) from public;
