-- PulseNet 0009: the admin payments overview. Run after 0008. Safe to run again.
-- Two views: what businesses pay PulseNet, and what hotspot customers pay the businesses.
-- Days are counted in Lagos time. Platform staff only.

create or replace function public.admin_payments_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Africa/Lagos')::date;
  start_of_day timestamptz := (today::timestamp at time zone 'Africa/Lagos');
begin
  if not public.is_platform_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    -- Customer payments across all businesses
    'customers', jsonb_build_object(
      'today',   (select jsonb_build_object('kobo', coalesce(sum(amount_kobo), 0), 'count', count(*)) from payments where status = 'successful' and paid_at >= start_of_day),
      'week',    (select jsonb_build_object('kobo', coalesce(sum(amount_kobo), 0), 'count', count(*)) from payments where status = 'successful' and paid_at >= start_of_day - interval '6 days'),
      'month',   (select jsonb_build_object('kobo', coalesce(sum(amount_kobo), 0), 'count', count(*)) from payments where status = 'successful' and paid_at >= start_of_day - interval '29 days'),
      'prev_month', (select coalesce(sum(amount_kobo), 0) from payments where status = 'successful' and paid_at >= start_of_day - interval '59 days' and paid_at < start_of_day - interval '29 days'),
      'failed_30d',  (select count(*) from payments where status = 'failed' and created_at >= start_of_day - interval '29 days'),
      'pending',     (select count(*) from payments where status = 'pending'),
      'tried_30d',   (select count(*) from payments where status in ('successful', 'failed') and created_at >= start_of_day - interval '29 days'),
      'fees_30d',    (select coalesce(sum(fee_kobo), 0) from payments where status = 'successful' and paid_at >= start_of_day - interval '29 days'),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day::date, 'kobo', coalesce(p.kobo, 0), 'count', coalesce(p.n, 0)) order by d.day), '[]'::jsonb)
                from generate_series(today - 29, today, interval '1 day') as d(day)
                left join (select (paid_at at time zone 'Africa/Lagos')::date as day, sum(amount_kobo) kobo, count(*) n
                           from payments where status = 'successful' and paid_at >= start_of_day - interval '29 days' group by 1) p
                on p.day = d.day::date),
      'top', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                select o.id, o.business_name as name, sum(p.amount_kobo) as kobo, count(*) as count
                from payments p join operators o on o.id = p.operator_id
                where p.status = 'successful' and p.paid_at >= start_of_day - interval '29 days'
                group by o.id, o.business_name order by sum(p.amount_kobo) desc limit 8) x),
      'methods', (select coalesce(jsonb_object_agg(method, kobo), '{}'::jsonb) from (
                select coalesce(method::text, 'other') as method, sum(amount_kobo) as kobo from payments
                where status = 'successful' and paid_at >= start_of_day - interval '29 days' group by 1) m),
      'recent', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                select p.id, p.reference, p.amount_kobo, p.status, p.method, p.gateway, coalesce(p.paid_at, p.created_at) as at, o.id as operator_id, o.business_name as business
                from payments p join operators o on o.id = p.operator_id
                order by coalesce(p.paid_at, p.created_at) desc limit 25) x)
    ),
    -- What businesses pay PulseNet
    'pulsenet', jsonb_build_object(
      'monthly_kobo', (select coalesce(sum(sp.price_kobo), 0) from subscriptions s join subscription_plans sp on sp.id = s.plan_id where s.status = 'active'),
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from subscriptions group by status) s),
      'no_subscription', (select count(*) from operators o where not exists (select 1 from subscriptions s where s.operator_id = o.id)),
      'by_plan', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                select sp.name, sp.price_kobo, count(s.operator_id) filter (where s.status = 'active') as active, count(s.operator_id) filter (where s.status = 'trial') as trial
                from subscription_plans sp left join subscriptions s on s.plan_id = sp.id
                group by sp.id, sp.name, sp.price_kobo order by sp.price_kobo) x),
      'invoices', (select coalesce(jsonb_object_agg(status, jsonb_build_object('count', n, 'kobo', kobo)), '{}'::jsonb) from (
                select status::text, count(*) n, coalesce(sum(amount_kobo), 0) kobo from invoices group by status) i),
      'paid_30d_kobo', (select coalesce(sum(amount_kobo), 0) from invoices where status = 'paid' and paid_at >= start_of_day - interval '29 days'),
      'trials_ending', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                select o.id, o.business_name as name, s.renews_at from subscriptions s join operators o on o.id = s.operator_id
                where s.status = 'trial' and s.renews_at < now() + interval '7 days' order by s.renews_at limit 20) x),
      'overdue', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                select o.id, o.business_name as name, s.renews_at, sp.name as plan, sp.price_kobo from subscriptions s
                join operators o on o.id = s.operator_id left join subscription_plans sp on sp.id = s.plan_id
                where s.status = 'past_due' order by s.renews_at limit 20) x),
      'recent_invoices', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                select i.id, i.number, i.amount_kobo, i.status, i.issued_at, i.paid_at, o.id as operator_id, o.business_name as business
                from invoices i join operators o on o.id = i.operator_id order by i.issued_at desc limit 15) x)
    )
  );
end $$;

revoke all on function public.admin_payments_overview() from public;
grant execute on function public.admin_payments_overview() to authenticated;
