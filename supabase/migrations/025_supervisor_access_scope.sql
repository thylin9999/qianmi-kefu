-- 025_supervisor_access_scope.sql
-- 区分总控与监管权限；监管专用账号不能进总控。

alter table public.supervisor_profiles
  add column if not exists access_scope text not null default 'both';

alter table public.supervisor_profiles
  drop constraint if exists supervisor_profiles_access_scope_check;

alter table public.supervisor_profiles
  add constraint supervisor_profiles_access_scope_check
  check (access_scope in ('both', 'supervise'));

update public.supervisor_profiles
set access_scope = 'both'
where access_scope is null;

drop function if exists public.create_supervisor(text, text);

create or replace function public.create_supervisor(
  p_account text,
  p_password text,
  p_scope text default 'both'
)
returns public.supervisor_profiles
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_account text := lower(btrim(p_account));
  clean_scope text := lower(btrim(coalesce(p_scope, 'both')));
  staff_email text;
  result public.supervisor_profiles;
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid() and access_scope = 'both'
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if clean_scope not in ('both', 'supervise') then
    raise exception 'INVALID_SCOPE';
  end if;

  if clean_account !~ '^[a-z0-9]{4,20}$' then
    raise exception 'INVALID_ACCOUNT';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  staff_email := clean_account || '@staff.local';

  if exists (select 1 from auth.users where email = staff_email) then
    raise exception 'ACCOUNT_TAKEN';
  end if;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_id,
    'authenticated',
    'authenticated',
    staff_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('staff_role', 'supervisor'),
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

  insert into auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    new_id,
    jsonb_build_object('sub', new_id::text, 'email', staff_email),
    'email',
    new_id::text,
    now(),
    now(),
    now()
  );

  delete from public.agent_profiles where id = new_id;

  insert into public.supervisor_profiles (id, account, access_scope)
  values (new_id, clean_account, clean_scope)
  returning * into result;

  return result;
end;
$$;

revoke all on function public.create_supervisor(text, text, text) from public;
grant execute on function public.create_supervisor(text, text, text) to authenticated;

create or replace function public.supervisor_access_scope(p_uid uuid)
returns text
language sql
security definer
set search_path = public
stable
as $$
  select access_scope
  from public.supervisor_profiles
  where id = p_uid
  limit 1;
$$;

revoke all on function public.supervisor_access_scope(uuid) from public;
grant execute on function public.supervisor_access_scope(uuid) to authenticated;