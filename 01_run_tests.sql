\set ON_ERROR_STOP on
-- Fixed ids for readability
\set opA '''11111111-1111-1111-1111-111111111111'''
create temp table t_ids (name text primary key, id uuid);
insert into t_ids values ('A','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('B','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),('ADMIN','cccccccc-cccc-cccc-cccc-cccccccccccc'),('SUP','dddddddd-dddd-dddd-dddd-dddddddddddd');
grant select on t_ids to authenticated, service_role;

-- 1. Password-backed sign-up: two operators; admin provisioned by trusted SQL; support invited
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@op-a.com', '{"business_name":"Operator A","role":"super_admin"}'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@op-b.com', '{"business_name":"Operator B"}');
insert into public.invites (email, role) values ('support@pulsenet.com', 'support');
insert into auth.users (id, email) values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'admin@pulsenet.com'), ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'support@pulsenet.com');
update public.profiles set role = 'super_admin', operator_id = null where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
delete from public.operators where email = 'admin@pulsenet.com';
do $$ begin
  assert (select count(*) from public.operators) = 2, 'two operators expected (staff must not create operators)';
  assert (select role from public.profiles where email = 'a@op-a.com') = 'owner', 'role in metadata must be ignored';
  assert (select role from public.profiles where email = 'admin@pulsenet.com') = 'super_admin', 'invited admin';
  assert (select operator_id from public.profiles where email = 'admin@pulsenet.com') is null, 'admin has no operator';
  assert (select count(*) from public.operator_settings) = 2 and (select count(*) from public.subscriptions) = 2, 'settings and trial created';
  raise notice 'PASS 1 sign-up and roles';
end $$;

-- 2. Operator A builds data
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
select * from public.create_router('Main router', 'Gate');
insert into public.plans (operator_id, name, price_kobo, duration_value, duration_unit, speed_mbps, data_cap_gb, devices)
  select public.current_operator_id(), '1 Day', 50000, 1, 'days', 5, 2, 1;
update public.operator_settings set voucher_format = '{"length":8,"group":4,"prefix":"","separator":"dash","charset":"safe","caseMode":"upper","expiryDays":30,"startFrom":"first-login"}' where operator_id = public.current_operator_id();
select public.generate_voucher_batch((select id from public.plans limit 1), 5, 'pn', 'Test batch');
do $$ begin
  assert (select count(*) from public.vouchers) = 5, '5 vouchers';
  assert (select count(*) from public.vouchers where code ~ '^PN-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$') = 5, 'code format with prefix';
  assert (select quantity from public.voucher_batches limit 1) = 5, 'batch quantity';
  raise notice 'PASS 2 operator A can build';
end $$;
commit;

-- 3. RADIUS rows were written
do $$ declare c text; begin
  select code into c from public.vouchers limit 1;
  assert (select count(*) from radius.radcheck where username = c) = 3, 'radcheck: password, simultaneous-use, expiration';
  assert (select value from radius.radreply where username = c and attribute = 'Session-Timeout') = '86400', 'session timeout';
  assert (select value from radius.radreply where username = c and attribute = 'Mikrotik-Rate-Limit') = '5M/5M', 'rate limit';
  assert (select value from radius.radreply where username = c and attribute = 'Mikrotik-Total-Limit') = '2147483648', 'data cap';
  assert (select count(*) from radius.nas where router_id is not null and nasname like 'pending-%') = 1, 'nas placeholder';
  raise notice 'PASS 3 RADIUS rows written (%)', c;
end $$;

-- 4. Isolation
create temp table t_opa as select id from public.operators where email = 'a@op-a.com';
grant select on t_opa to authenticated;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
do $$ begin
  assert (select count(*) from public.vouchers) = 0, 'B must not see A vouchers';
  assert (select count(*) from public.routers) = 0, 'B must not see A routers';
  assert (select count(*) from public.plans) = 0, 'B must not see A plans';
  assert (select count(*) from public.operators) = 1, 'B sees only itself';
  assert (select count(*) from public.profiles) = 1, 'B sees only own profile';
  begin
    insert into public.plans (operator_id, name, price_kobo, duration_value, duration_unit, speed_mbps)
      select id, 'x', 1, 1, 'days', 1 from t_opa;
    raise exception 'insert into another operator should fail';
  exception when insufficient_privilege or others then
    if sqlerrm like 'insert into another%' then raise; end if;
  end;
  begin perform public.get_router_secret((select id from public.routers limit 1)); end;
  assert public.get_router_secret('00000000-0000-0000-0000-000000000000') is null, 'no secret for unknown router';
  raise notice 'PASS 4 operator isolation';
end $$;
commit;

-- 5. Platform staff and agents
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
do $$ declare n int; begin
  assert (select count(*) from public.vouchers) = 5 and (select count(*) from public.operators) = 2, 'admin sees all';
  assert public.is_super_admin(), 'is super admin';
  update public.operators set status = 'suspended' where email = 'b@op-b.com'; get diagnostics n = row_count;
  assert n = 1, 'admin can suspend an operator';
  raise notice 'PASS 5a admin sees all and can suspend';
end $$;
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-dddddddddddd', true);
do $$ declare n int; begin
  assert (select count(*) from public.vouchers) = 5, 'support sees all';
  update public.operators set status = 'active' where email = 'b@op-b.com'; get diagnostics n = row_count;
  assert n = 0, 'support is read-only';
  raise notice 'PASS 5b support is read-only';
end $$;
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
do $$ begin
  assert public.current_operator_id() is null, 'suspended operator loses access';
  assert (select count(*) from public.plans) = 0, 'suspended sees nothing';
  raise notice 'PASS 5c suspended operator locked out';
end $$;
commit;

-- 6. Guards
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
do $$ declare c text; n int; begin
  begin update public.profiles set role = 'super_admin' where id = auth.uid(); raise exception 'role change should fail';
  exception when others then if sqlerrm like 'role change%' then raise; end if; end;
  begin update public.operators set status = 'suspended' where id = public.current_operator_id(); raise exception 'status change should fail';
  exception when others then if sqlerrm like 'status change%' then raise; end if; end;
  select code into c from public.vouchers limit 1;
  begin update public.vouchers set code = 'HACK-0000' where code = c; raise exception 'code change should fail';
  exception when others then if sqlerrm like 'code change%' then raise; end if; end;
  begin insert into public.vouchers (operator_id, batch_id, plan_id, code) select operator_id, batch_id, plan_id, 'FREE-0001' from public.vouchers limit 1; raise exception 'direct insert should fail';
  exception when others then if sqlerrm like 'direct insert%' then raise; end if; end;
  begin perform 1 from radius.radcheck limit 1; raise exception 'radius read should fail';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from public.gateway_credentials) = 0, 'gateway credentials hidden';
  update public.vouchers set status = 'disabled' where code = c;
  raise notice 'PASS 6 guards';
end $$;
commit;
do $$ declare c text; begin
  select code into c from public.vouchers where status = 'disabled';
  assert (select count(*) from radius.radcheck where username = c) = 0, 'disabled voucher removed from RADIUS';
  raise notice 'PASS 6b disabled voucher removed from RADIUS';
end $$;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
update public.vouchers set status = 'unused' where status = 'disabled';
commit;
do $$ declare c text; begin
  select code into c from public.vouchers limit 1;
  assert (select count(*) from radius.radcheck) = 15, 're-enabled voucher restored (5 vouchers x 3 rows)';
  raise notice 'PASS 6c re-enable restores RADIUS rows';
end $$;

-- 7. Plan change resync, accounting import, expiry, public portal
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
update public.plans set speed_mbps = 10;
commit;
do $$ begin
  assert (select count(*) from radius.radreply where attribute = 'Mikrotik-Rate-Limit' and value = '10M/10M') = 5, 'plan change resynced';
  raise notice 'PASS 7a plan change resync';
end $$;
-- pretend the router is reachable and a customer logged in
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false);
select public.set_router_address((select id from public.routers limit 1), '10.9.0.2');
select set_config('request.jwt.claim.sub', '', false);
reset role;
insert into radius.radacct (acctsessionid, acctuniqueid, username, nasipaddress, acctstarttime, acctupdatetime, acctstoptime, acctinputoctets, acctoutputoctets, callingstationid, framedipaddress, acctterminatecause)
  select 's1', 'u1', code, '10.9.0.2', now() - interval '2 hours', now() - interval '1 hour', now() - interval '1 hour', 1000, 5000, 'AA:BB:CC:DD:EE:FF', '192.168.88.10', 'Session-Timeout' from public.vouchers limit 1;
set role service_role;
do $$ begin
  perform public.sync_accounting();
  assert (select count(*) from public.sessions) = 1, 'session imported';
  assert (select bytes_down from public.sessions) = 5000 and (select bytes_up from public.sessions) = 1000, 'bytes mapped';
  assert (select count(*) from public.devices) = 1, 'device created';
  assert (select count(*) from public.vouchers where status = 'used') = 1, 'voucher used after session timeout';
  assert (select status from public.routers limit 1) = 'offline', 'router offline: last update older than 10 minutes';
  update public.vouchers set expires_at = now() - interval '1 day' where status = 'unused';
  assert public.expire_vouchers() = 4, 'four unused vouchers expired';
  raise notice 'PASS 7b accounting import, used and expired';
end $$;
reset role;
do $$ begin
  assert (select count(*) from radius.radcheck) = 0, 'expired and used vouchers have no RADIUS rows';
  raise notice 'PASS 7c RADIUS rows cleaned';
end $$;
create temp table t_r as select id from public.routers limit 1;
grant select on t_r to anon;
set role anon;
do $$ declare cfg jsonb; begin
  cfg := public.portal_config((select id from t_r));
  assert cfg is not null and jsonb_array_length(cfg->'plans') = 1, 'anonymous customer page can read branding and active plans';
  begin perform 1 from public.plans limit 1; raise exception 'anon must not read plans';
  exception when insufficient_privilege then null; end;
  begin perform public.generate_voucher_batch(gen_random_uuid(), 1); raise exception 'anon must not generate vouchers';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS 7d anonymous visitors only get the customer page data';
end $$;
reset role;
do $$ begin raise notice 'ALL TESTS PASSED'; end $$;
