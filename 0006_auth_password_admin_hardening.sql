-- Apply this migration to an existing installation to require password-backed
-- email accounts and prevent an email-only invite from granting super_admin.
-- Remove unused legacy super-admin invites; they had no password-bound account.
delete from public.invites where role = 'super_admin' and accepted_at is null;

alter table public.invites drop constraint if exists invites_role_scope;
alter table public.invites add constraint invites_role_scope check (
  (role = 'support' and operator_id is null) or
  (role = 'super_admin' and operator_id is null and accepted_at is not null) or
  (role in ('owner', 'staff', 'agent') and operator_id is not null)
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  inv public.invites;
  op uuid;
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce(new.encrypted_password, '') = '' then
    raise exception 'PulseNet accounts must use email and password authentication';
  end if;

  select * into inv from public.invites
  where lower(email) = lower(new.email) and accepted_at is null limit 1;

  if found then
    if inv.role = 'super_admin' then
      raise exception 'Super admins must be provisioned by a trusted administrator, not an email invite';
    end if;
    insert into public.profiles (id, operator_id, role, full_name, email, phone)
    values (new.id, inv.operator_id, inv.role, coalesce(meta->>'full_name', ''), new.email, coalesce(meta->>'phone', ''));
    update public.invites set accepted_at = now() where id = inv.id;
  else
    insert into public.operators (business_name, email, phone)
    values (coalesce(meta->>'business_name', ''), new.email, coalesce(meta->>'phone', '')) returning id into op;
    insert into public.profiles (id, operator_id, role, full_name, email, phone)
    values (new.id, op, 'owner', coalesce(meta->>'full_name', ''), new.email, coalesce(meta->>'phone', ''));
  end if;
  return new;
end $$;
