-- PulseNet 0008: record team actions in the activity log, and admin support lookups.
-- Run after 0007. Safe to run again.

-- 1. Activity log ----------------------------------------------------------------
-- Records what a signed-in person changed. Changes made by the system (router check-ins,
-- voucher expiry, the SQL editor) have no signed-in person and are not recorded.
create or replace function public.log_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  rec jsonb;
  before jsonb;
  op uuid;
  act text;
  label text;
  changes jsonb := '{}'::jsonb;
  k text;
  watch text[];
  secret boolean := tg_table_name in ('operator_settings', 'gateway_credentials');
begin
  if uid is null then return null; end if;
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  before := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  op := case when tg_table_name = 'operators' then (rec->>'id')::uuid else (rec->>'operator_id')::uuid end;
  if op is null then return null; end if;

  watch := case tg_table_name
    when 'plans' then array['name','price_kobo','duration_value','duration_unit','speed_mbps','data_cap_gb','devices','active']
    when 'routers' then array['name','site','brand']
    when 'agents' then array['name','phone','email','area','commission_percent','active']
    when 'vouchers' then array['status']
    when 'profiles' then array['role','status']
    when 'operators' then array['business_name','email','phone','country','currency','timezone','address']
    when 'operator_settings' then array['branding','notifications','gateway','router_defaults','voucher_format']
    when 'gateway_credentials' then array['provider','public_key','secret_key_encrypted','live']
    else array[]::text[] end;

  if tg_op = 'UPDATE' then
    foreach k in array watch loop
      if (before->k) is distinct from (rec->k) then
        -- Settings and payment keys: record which part changed, never the values.
        changes := changes || jsonb_build_object(k, case when secret then 'true'::jsonb else jsonb_build_array(before->k, rec->k) end);
      end if;
    end loop;
    if changes = '{}'::jsonb then return null; end if;
  end if;

  label := coalesce(rec->>'name', rec->>'code', rec->>'full_name', rec->>'email', rec->>'business_name', '');
  act := case tg_table_name
    when 'plans' then 'plan.' || lower(case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end)
    when 'routers' then case tg_op when 'UPDATE' then 'router.update' else 'router.delete' end
    when 'agents' then 'agent.' || lower(case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end)
    when 'vouchers' then case rec->>'status' when 'disabled' then 'voucher.disable' when 'unused' then 'voucher.enable' else 'voucher.update' end
    when 'invites' then case tg_op when 'INSERT' then 'member.invite' else 'invite.cancel' end
    when 'profiles' then 'member.update'
    when 'operators' then 'business.update'
    when 'operator_settings' then 'settings.update'
    when 'gateway_credentials' then 'gateway.update'
  end;
  if tg_table_name = 'invites' then label := rec->>'email'; end if;

  insert into audit_logs (operator_id, user_id, action, details)
  values (op, uid, act, jsonb_strip_nulls(jsonb_build_object(
    'name', nullif(label, ''),
    'role', case when tg_table_name in ('invites', 'profiles') then rec->>'role' end,
    'changes', case when changes = '{}'::jsonb then null else changes end)));
  return null;
end $$;

revoke all on function public.log_activity() from public;

drop trigger if exists activity_log on public.plans;
create trigger activity_log after insert or update or delete on public.plans for each row execute function public.log_activity();
drop trigger if exists activity_log on public.routers;
create trigger activity_log after update or delete on public.routers for each row execute function public.log_activity();
drop trigger if exists activity_log on public.agents;
create trigger activity_log after insert or update or delete on public.agents for each row execute function public.log_activity();
drop trigger if exists activity_log on public.vouchers;
create trigger activity_log after update of status on public.vouchers for each row execute function public.log_activity();
drop trigger if exists activity_log on public.invites;
create trigger activity_log after insert or delete on public.invites for each row execute function public.log_activity();
drop trigger if exists activity_log on public.profiles;
create trigger activity_log after update on public.profiles for each row execute function public.log_activity();
drop trigger if exists activity_log on public.operators;
create trigger activity_log after update on public.operators for each row execute function public.log_activity();
drop trigger if exists activity_log on public.operator_settings;
create trigger activity_log after update on public.operator_settings for each row execute function public.log_activity();
drop trigger if exists activity_log on public.gateway_credentials;
create trigger activity_log after insert or update on public.gateway_credentials for each row execute function public.log_activity();

create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);

-- Support staff may also record what they did (password reset sent, etc.).
create or replace function public.log_admin_action(p_operator uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into audit_logs (operator_id, user_id, action, details)
  values (p_operator, auth.uid(), left(p_action, 60), coalesce(p_details, '{}'::jsonb));
end $$;

-- 2. Support search ----------------------------------------------------------------
-- One search box: businesses, people, vouchers, payments and routers. Platform staff only.
create or replace function public.admin_search(p_query text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  q text := trim(coalesce(p_query, ''));
  pat text;
  digits text;
begin
  if not public.is_platform_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if length(q) < 2 then return '{}'::jsonb; end if;
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  digits := right(regexp_replace(q, '\D', '', 'g'), 10);
  return jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(x) from (
      select o.id, o.business_name as name, o.email, o.phone, o.status from operators o
      where o.business_name ilike pat or o.email ilike pat
         or (length(digits) >= 7 and regexp_replace(o.phone, '\D', '', 'g') like '%' || digits)
      order by o.business_name limit 8) x), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(x) from (
      select p.id, p.full_name as name, p.email, p.phone, p.role, p.status, p.operator_id, o.business_name as business
      from profiles p left join operators o on o.id = p.operator_id
      where p.email ilike pat or p.full_name ilike pat
         or (length(digits) >= 7 and regexp_replace(p.phone, '\D', '', 'g') like '%' || digits)
      order by p.email limit 8) x), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(x) from (
      select i.id, i.email, i.role, i.created_at, i.operator_id, o.business_name as business
      from invites i left join operators o on o.id = i.operator_id
      where i.accepted_at is null and i.email ilike pat order by i.created_at desc limit 8) x), '[]'::jsonb),
    'vouchers', coalesce((select jsonb_agg(x) from (
      select v.code, v.status, o.business_name as business, v.operator_id
      from vouchers v join operators o on o.id = v.operator_id
      where v.code = upper(q) or (length(q) >= 4 and v.code like upper(replace(replace(q, '%', ''), '_', '')) || '%')
      order by (v.code = upper(q)) desc, v.code limit 8) x), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(x) from (
      select pm.id, pm.reference, pm.amount_kobo, pm.status, pm.paid_at, pm.created_at, o.business_name as business, pm.operator_id
      from payments pm join operators o on o.id = pm.operator_id
      where pm.reference ilike pat order by pm.created_at desc limit 8) x), '[]'::jsonb),
    'routers', coalesce((select jsonb_agg(x) from (
      select r.id, r.name, r.site, r.status, r.last_seen_at, o.business_name as business, r.operator_id
      from routers r join operators o on o.id = r.operator_id
      where r.name ilike pat or r.nas_identifier = q or r.public_ip::text = q
      order by r.name limit 8) x), '[]'::jsonb)
  );
end $$;

-- 3. Voucher lookup -----------------------------------------------------------------
-- Everything about one voucher code: why it may not be working, and where it was used.
create or replace function public.admin_voucher_lookup(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v vouchers;
begin
  if not public.is_platform_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v from vouchers where code = upper(trim(p_code));
  if not found then return null; end if;
  return jsonb_build_object(
    'code', v.code, 'status', v.status, 'created_at', v.created_at, 'redeemed_at', v.redeemed_at, 'expires_at', v.expires_at,
    'business', (select jsonb_build_object('id', o.id, 'name', o.business_name, 'status', o.status, 'phone', o.phone) from operators o where o.id = v.operator_id),
    'plan', (select jsonb_build_object('name', p.name, 'price_kobo', p.price_kobo, 'duration_value', p.duration_value, 'duration_unit', p.duration_unit, 'speed_mbps', p.speed_mbps, 'data_cap_gb', p.data_cap_gb, 'devices', p.devices, 'active', p.active) from plans p where p.id = v.plan_id),
    'batch', (select jsonb_build_object('name', b.name, 'created_at', b.created_at) from voucher_batches b where b.id = v.batch_id),
    'agent', (select jsonb_build_object('name', a.name, 'phone', a.phone) from agent_batches ab join agents a on a.id = ab.agent_id where ab.batch_id = v.batch_id limit 1),
    'sessions', coalesce((select jsonb_agg(x) from (
      select s.started_at, s.stopped_at, s.mac_address, s.ip, s.bytes_down, s.bytes_up, s.terminate_cause, r.name as router
      from sessions s left join routers r on r.id = s.router_id
      where s.voucher_id = v.id order by s.started_at desc limit 10) x), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(x) from (
      select pm.reference, pm.amount_kobo, pm.status, pm.method, pm.paid_at, pm.created_at
      from payments pm where pm.voucher_id = v.id order by pm.created_at desc limit 5) x), '[]'::jsonb)
  );
end $$;

revoke all on function public.admin_search(text), public.admin_voucher_lookup(text) from public;
grant execute on function public.admin_search(text), public.admin_voucher_lookup(text), public.log_admin_action(uuid, text, jsonb) to authenticated;
