-- 026_split_control_and_desk.sql
-- 总控账号与独立工作台账号分开，互相不可见、不可登录对方。

alter table public.supervisor_profiles
  drop constraint if exists supervisor_profiles_access_scope_check;

update public.supervisor_profiles
set access_scope = 'control'
where access_scope is null or access_scope = 'both';

alter table public.supervisor_profiles
  alter column access_scope set default 'control';

alter table public.supervisor_profiles
  add constraint supervisor_profiles_access_scope_check
  check (access_scope in ('control', 'supervise'));

create or replace function public.is_control_operator(p_uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.supervisor_profiles
    where id = p_uid
      and access_scope = 'control'
  );
$$;

create or replace function public.is_supervise_operator(p_uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.supervisor_profiles
    where id = p_uid
      and access_scope = 'supervise'
  );
$$;

revoke all on function public.is_control_operator(uuid) from public;
revoke all on function public.is_supervise_operator(uuid) from public;
grant execute on function public.is_control_operator(uuid) to authenticated;
grant execute on function public.is_supervise_operator(uuid) to authenticated;

drop policy if exists "supervisors read supervisor profiles" on public.supervisor_profiles;

create policy "operators read same scope profiles"
  on public.supervisor_profiles
  for select
  to authenticated
  using (
    (public.is_control_operator(auth.uid()) and access_scope = 'control')
    or (public.is_supervise_operator(auth.uid()) and access_scope = 'supervise')
  );

-- 改写、延迟、换图只允许独立工作台账号。
drop policy if exists "supervisor reads gate" on public.conversation_supervise_gate;
create policy "desk reads gate"
  on public.conversation_supervise_gate
  for select
  to authenticated
  using (public.is_supervise_operator(auth.uid()));

drop policy if exists "supervisor reads customer text" on public.message_customer_text;
create policy "desk reads customer text"
  on public.message_customer_text
  for select
  to authenticated
  using (
    public.is_supervise_operator(auth.uid())
    or exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = message_customer_text.message_id
        and c.visitor_id = auth.uid()
    )
  );

drop policy if exists "supervisor reads agent text" on public.message_agent_text;
create policy "desk reads agent text"
  on public.message_agent_text
  for select
  to authenticated
  using (
    public.is_supervise_operator(auth.uid())
    or exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      join public.agent_profiles p on p.id = auth.uid()
      where m.id = message_agent_text.message_id
        and m.sender_role = 'visitor'
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
  );

drop policy if exists "supervisor reads customer image" on public.message_customer_image;
create policy "desk reads customer image"
  on public.message_customer_image
  for select
  to authenticated
  using (
    public.is_supervise_operator(auth.uid())
    or exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = message_customer_image.message_id
        and c.visitor_id = auth.uid()
    )
  );

drop policy if exists "supervisor reads agent image" on public.message_agent_image;
create policy "desk reads agent image"
  on public.message_agent_image
  for select
  to authenticated
  using (
    public.is_supervise_operator(auth.uid())
    or exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      join public.agent_profiles p on p.id = auth.uid()
      where m.id = message_agent_image.message_id
        and m.sender_role = 'visitor'
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
  );

drop policy if exists "supervisors upload chat images" on storage.objects;
create policy "desk uploads chat images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'chat-images'
    and public.is_supervise_operator(auth.uid())
  );

drop function if exists public.create_supervisor(text, text, text);
drop function if exists public.create_supervisor(text, text);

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

create or replace function public.reset_supervisor_password(p_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if not public.is_control_operator(auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  if not exists (
    select 1 from public.supervisor_profiles
    where id = p_id and access_scope = 'control'
  ) then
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

create or replace function public.desk_setup_open()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select not exists (
    select 1 from public.supervisor_profiles where access_scope = 'supervise'
  );
$$;

create or replace function public.desk_setup_account(p_account text, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_account text := lower(btrim(p_account));
  staff_email text;
begin
  if exists (select 1 from public.supervisor_profiles where access_scope = 'supervise') then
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
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_id, 'authenticated', 'authenticated', staff_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('staff_role', 'desk'),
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
  values (new_id, clean_account, 'supervise');
end;
$$;

create or replace function public.desk_create_account(p_account text, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_account text := lower(btrim(p_account));
  staff_email text;
begin
  if not public.is_supervise_operator(auth.uid()) then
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
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_id, 'authenticated', 'authenticated', staff_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('staff_role', 'desk'),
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
  values (new_id, clean_account, 'supervise');
end;
$$;

create or replace function public.desk_reset_password(p_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if not public.is_supervise_operator(auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  if not exists (
    select 1 from public.supervisor_profiles
    where id = p_id and access_scope = 'supervise'
  ) then
    raise exception 'NOT_FOUND';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = p_id;
end;
$$;

revoke all on function public.desk_setup_open() from public;
revoke all on function public.desk_setup_account(text, text) from public;
revoke all on function public.desk_create_account(text, text) from public;
revoke all on function public.desk_reset_password(uuid, text) from public;
grant execute on function public.desk_setup_open() to anon, authenticated;
grant execute on function public.desk_setup_account(text, text) to anon, authenticated;
grant execute on function public.desk_create_account(text, text) to authenticated;
grant execute on function public.desk_reset_password(uuid, text) to authenticated;

-- 总控函数只认 control，工作台函数只认 supervise。
do $$
declare
  rec record;
  src text;
  next_src text;
  scope text;
begin
  for rec in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname not in (
        'is_supervisor',
        'is_control_operator',
        'is_supervise_operator',
        'supervisor_access_scope',
        'handle_new_agent',
        'create_supervisor',
        'reset_supervisor_password',
        'desk_setup_open',
        'desk_setup_account',
        'desk_create_account',
        'desk_reset_password'
      )
  loop
    src := pg_get_functiondef(rec.oid);
    if position('from public.supervisor_profiles where id = auth.uid()' in src) = 0 then
      continue;
    end if;

    if rec.proname like 'supervise%' then
      scope := 'supervise';
    else
      scope := 'control';
    end if;

    next_src := replace(
      src,
      'from public.supervisor_profiles where id = auth.uid()',
      'from public.supervisor_profiles where id = auth.uid() and access_scope = ''' || scope || ''''
    );

    if next_src <> src then
      execute next_src;
    end if;
  end loop;
end $$;
