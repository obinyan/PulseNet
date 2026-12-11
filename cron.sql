-- Optional. Run only after enabling the pg_cron extension (Database > Extensions) and connecting routers.
select cron.schedule('pulsenet-accounting', '* * * * *', $$ select public.sync_accounting() $$);
select cron.schedule('pulsenet-expire-vouchers', '*/10 * * * *', $$ select public.expire_vouchers() $$);
