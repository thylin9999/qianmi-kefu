-- 004_staff_accounts.sql
-- 执行顺序：第 4 个。先执行 001、002、003。
-- 可以重复执行。
--
-- 内置客服账号，密码都是 aa2222：
--   aa1111  →  aa1111@staff.local
--   aa2222  →  aa2222@staff.local
-- 登录页直接填 aa1111 或 aa2222。

create extension if not exists pgcrypto with schema extensions;

create or replace function public.seed_staff_account(p_account text, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  staff_email text := lower(p_account) || '@staff.local';
begin
  if exists (select 1 from auth.users where email = staff_email) then
    return;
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
    '{}'::jsonb,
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
end;
$$;

select public.seed_staff_account('aa1111', 'aa2222');
select public.seed_staff_account('aa2222', 'aa2222');

revoke all on function public.seed_staff_account(text, text) from public, anon, authenticated;
