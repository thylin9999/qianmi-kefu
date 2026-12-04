-- 027_delete_control_admin.sql
-- 总控可删除其他管理员。已被客服占用的账号给出明确原因。

create or replace function public.create_supervisor(p_account text, p_password text)
returns public.supervisor_profiles
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_account text := lower(btrim(p_account));
  staff_email text;
  result public.supervisor_profiles;
begin
  if not public.is_control_operator(auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if clean_account !~ '^[a-z0-9]{4,20}$' then
    raise exception 'INVALID_ACCOUNT';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  staff_email := clean_account || '@staff.local';

  if exists (select 1 from public.agent_profiles where account = clean_account) then
    raise exception 'AGENT_ACCOUNT';
  end if;

  if exists (select 1 from auth.users where email = staff_email) then
    raise exception 'ACCOUNT_TAKEN';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_id, 'authenticated', 'authenticated', staff_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('staff_role', 'control'),
    now(), now(), '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), new_id,
    jsonb_build_object('sub', new_id::text, 'email', staff_email),
    'email', new_id::text, now(), now(), now()
  );

  delete from public.agent_profiles where id = new_id;

  insert into public.supervisor_profiles (id, account, access_scope)
  values (new_id, clean_account, 'control')
  returning * into result;

  return result;
end;
$$;

create or replace function public.delete_supervisor(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_control_operator(auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if p_id = auth.uid() then
    raise exception 'CANNOT_DELETE_SELF';
  end if;

  if not exists (
    select 1 from public.supervisor_profiles
    where id = p_id and access_scope = 'control'
  ) then
    raise exception 'NOT_FOUND';
  end if;

  delete from auth.users where id = p_id;
end;
$$;

revoke all on function public.delete_supervisor(uuid) from public;
grant execute on function public.delete_supervisor(uuid) to authenticated;