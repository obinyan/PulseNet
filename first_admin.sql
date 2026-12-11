-- Promote a freshly created email/password Auth user to the first PulseNet super admin.
-- First create the user in Supabase Dashboard > Authentication > Users > Add user,
-- with the email and a unique strong password. The signup hook creates an owner profile.
-- Replace the email below, then run this block in SQL Editor.
-- This is only for a brand-new account with no operator data.
do $$
declare
  target_email text := lower('admin@your-company.com');
  target_id uuid;
  target_operator uuid;
begin
  select id, operator_id into target_id, target_operator
  from public.profiles
  where lower(email) = target_email
  for update;

  if target_id is null then
    raise exception 'No PulseNet profile found for %. Create the Auth user with email and password first.', target_email;
  end if;
  if target_operator is null then
    raise exception 'This account is already a platform account or has no operator to promote.';
  end if;
  if exists (
    select 1 from public.profiles
    where operator_id = target_operator and id <> target_id
  ) then
    raise exception 'This operator has other profiles; refusing to remove its operator account.';
  end if;

  update public.profiles
  set role = 'super_admin', operator_id = null
  where id = target_id;

  -- The signup hook created an empty operator plus its default settings/subscription.
  -- Remove that empty tenant after detaching the admin profile.
  delete from public.operators where id = target_operator;
end $$;

-- Require email confirmation in Authentication settings and enable MFA for the admin
-- account at first login. Never put the password in this SQL file.
