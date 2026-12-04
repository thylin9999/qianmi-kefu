-- 023_control_supervisors.sql
-- 总控可创建后台管理员、重置管理员与客服密码。

drop policy if exists "supervisors read supervisor directory" on public.supervisor_profiles;

create policy "supervisors read supervisor directory"
  on public.supervisor_profiles
  for select
  to authenticated
  using (exists (select 1 from public.supervisor_profiles s where s.id = auth.uid()));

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
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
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

  insert into public.supervisor_profiles (id, account)
  values (new_id, clean_account)
  returning * into result;

  return result;
end;
$$;

create or replace function public.reset_supervisor_password(p_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  if not exists (select 1 from public.supervisor_profiles where id = p_id) then
    raise exception 'NOT_FOUND';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = p_id;
end;
$$;

revoke all on function public.create_supervisor(text, text) from public;
revoke all on function public.reset_supervisor_password(uuid, text) from public;
grant execute on function public.create_supervisor(text, text) to authenticated;
grant execute on function public.reset_supervisor_password(uuid, text) to authenticated;