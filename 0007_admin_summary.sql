-- PulseNet 0007: totals for the platform admin's business detail page.
-- Run after 0001-0006. Only platform staff (super_admin, support) get an answer.

create or replace function public.admin_operator_summary(p_operator uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  result jsonb;
begin
  if not public.is_platform_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'routers_total',   (select count(*) from routers where operator_id = p_operator),
    'routers_online',  (select count(*) from routers where operator_id = p_operator and status = 'online'),
    'users_online',    (select coalesce(sum(users_online), 0) from routers where operator_id = p_operator),
    'sessions_live',   (select count(*) from sessions where operator_id = p_operator and stopped_at is null),
    'customers',       (select count(*) from customers where operator_id = p_operator),
    'plans',           (select count(*) from plans where operator_id = p_operator),
    'plans_active',    (select count(*) from plans where operator_id = p_operator and active),
    'batches',         (select count(*) from voucher_batches where operator_id = p_operator),
    'agents',          (select count(*) from agents where operator_id = p_operator),
    'vouchers',        (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                          from (select status, count(*) n from vouchers where operator_id = p_operator group by status) v),
    'revenue_total_kobo', (select coalesce(sum(amount_kobo), 0) from payments where operator_id = p_operator and status = 'successful'),
    'revenue_30d_kobo',   (select coalesce(sum(amount_kobo), 0) from payments where operator_id = p_operator and status = 'successful' and paid_at >= now() - interval '30 days'),
    'revenue_month_kobo', (select coalesce(sum(amount_kobo), 0) from payments where operator_id = p_operator and status = 'successful' and paid_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'),
    'payments_count',     (select count(*) from payments where operator_id = p_operator and status = 'successful'),
    'last_payment_at',    (select max(paid_at) from payments where operator_id = p_operator and status = 'successful'),
    'last_router_seen_at',(select max(last_seen_at) from routers where operator_id = p_operator)
  ) into result;
  return result;
end $$;

revoke all on function public.admin_operator_summary(uuid) from public;
grant execute on function public.admin_operator_summary(uuid) to authenticated;

-- Platform staff record what they did to a business (suspend, reactivate, ...).
create or replace function public.log_admin_action(p_operator uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into audit_logs (operator_id, user_id, action, details)
  values (p_operator, auth.uid(), left(p_action, 60), coalesce(p_details, '{}'::jsonb));
end $$;

revoke all on function public.log_admin_action(uuid, text, jsonb) from public;
grant execute on function public.log_admin_action(uuid, text, jsonb) to authenticated;
