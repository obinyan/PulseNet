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
