-- PulseNet 0012: new prices. Run after 0011. Safe to run again.
--
--   Starter  2 routers    ₦10,000 a month   ₦100,000 a year
--   Growth   10 routers   ₦25,000 a month   ₦250,000 a year
--   Pro      30 routers   ₦50,000 a month   ₦500,000 a year
--
-- Yearly = 12 months for the price of 10. Every new business still gets a 14-day free
-- trial on Growth, and 7 days' grace after a missed payment (platform_settings).
-- The fee on online voucher sales stays at 0% for now (planned: 1% later).
--
-- Invoices already issued keep the amount they were issued with. New invoices use these prices.

update public.subscription_plans set price_kobo = 1000000, yearly_price_kobo = 10000000 where code = 'starter';
update public.subscription_plans set price_kobo = 2500000, yearly_price_kobo = 25000000 where code = 'growth';
update public.subscription_plans set price_kobo = 5000000, yearly_price_kobo = 50000000 where code = 'pro';

update public.platform_settings set trial_days = 14, grace_days = 7, trial_plan_code = 'growth' where id;

select code, name, price_kobo / 100 as naira_a_month, yearly_price_kobo / 100 as naira_a_year
from public.subscription_plans order by sort_order;
