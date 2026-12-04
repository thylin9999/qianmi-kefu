-- 011_control.sql
-- 执行顺序：第 11 个。先执行 001 到 010。
-- 可以重复执行。
--
-- 总控创建客服时必须填写对外昵称。
-- 客服接入或转接后，客户看到的是这个昵称。
-- 停用只禁止登录和上线，不转走正在接待的会话。

alter table public.agent_profiles
  add column if not exists display_name text;

alter table public.agent_profiles
  add column if not exists disabled boolean not null default false;

update public.agent_profiles
set display_name = case account
  when 'aa1111' then '客服一'
  when 'aa2222' then '客服二'
  else account
end
where display_name is null or btrim(display_name) = '';

alter table public.agent_profiles
  alter column display_name set not null;

alter table public.agent_profiles
  drop constraint if exists agent_profiles_display_name_length;

alter table public.agent_profiles
  add constraint agent_profiles_display_name_length
  check (char_length(btrim(display_name)) between 1 and 20);

alter table public.conversations
  add column if not exists agent_name text;

update public.conversations as conversation
set agent_name = profile.display_name
from public.agent_profiles as profile
where conversation.agent_id = profile.id
  and conversation.status = 'active'
  and (conversation.agent_name is null or btrim(conversation.agent_name) = '');

create table if not exists public.site_settings (
  id integer primary key,
  page_title text not null,
  welcome_text text not null default '',
  updated_at timestamptz not null default now(),
  constraint site_settings_singleton check (id = 1),
  constraint site_settings_title_length check (char_length(btrim(page_title)) between 1 and 40),
  constraint site_settings_welcome_length check (char_length(welcome_text) <= 200)
);

insert into public.site_settings (id, page_title, welcome_text)
values (1, '在线客服', '')
on conflict (id) do nothing;

alter table public.site_settings enable row level security;

drop policy if exists "anyone reads site settings" on public.site_settings;

create policy "anyone reads site settings"
  on public.site_settings
  for select
  to anon, authenticated
  using (true);

grant select on public.site_settings to anon, authenticated;
revoke insert, update, delete on public.site_settings from anon, authenticated;

drop policy if exists "supervisor reads agent profiles" on public.agent_profiles;

create policy "supervisor reads agent profiles"
  on public.agent_profiles
  for select
  to authenticated
  using (exists (
    select 1 from public.supervisor_profiles
    where supervisor_profiles.id = auth.uid()
  ));

create or replace function public.handle_new_agent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is null then
    return new;
  end if;

  if new.email ilike 'supervisor@staff.local' then
    insert into public.supervisor_profiles (id, account)
    values (new.id, 'supervisor')
    on conflict (id) do nothing;
    return new;
  end if;

  insert into public.agent_profiles (id, account, display_name)
  values (
    new.id,
    case
      when new.email ilike '%@staff.local' then split_part(new.email, '@', 1)
      else new.email
    end,
    case
      when new.email ilike '%@staff.local' then split_part(new.email, '@', 1)
      else left(new.email, 20)
    end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function public.set_my_online(p_online boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid()
  ) then
    raise exception 'NO_PROFILE';
  end if;

  if p_online and exists (
    select 1 from public.agent_profiles where id = auth.uid() and disabled
  ) then
    raise exception 'DISABLED';
  end if;

  update public.agent_profiles
  set is_online = p_online, updated_at = now()
  where id = auth.uid();

  return p_online;
end;
$$;

create or replace function public.accept_conversation(p_id uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
  agent_label text;
begin
  select display_name
  into agent_label
  from public.agent_profiles
  where id = auth.uid()
    and is_online
    and not disabled;

  if agent_label is null then
    raise exception 'OFFLINE';
  end if;

  update public.conversations
  set status = 'active',
      agent_id = auth.uid(),
      agent_name = agent_label,
      updated_at = now()
  where id = p_id and status = 'waiting'
  returning * into result;

  if not found then
    raise exception 'NOT_WAITING';
  end if;

  return result;
end;
$$;

create or replace function public.list_online_agents()
returns table (agent_id uuid, agent_account text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where agent_profiles.id = auth.uid()
  ) then
    raise exception 'NO_PROFILE';
  end if;

  return query
  select agent_profiles.id, agent_profiles.account
  from public.agent_profiles
  where agent_profiles.is_online
    and not agent_profiles.disabled
    and agent_profiles.id <> auth.uid()
  order by agent_profiles.account;
end;
$$;

create or replace function public.transfer_conversation(p_id uuid, p_agent_id uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
  agent_label text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'NO_PROFILE';
  end if;

  select display_name
  into agent_label
  from public.agent_profiles
  where id = p_agent_id
    and is_online
    and not disabled
    and id <> auth.uid();

  if agent_label is null then
    raise exception 'NO_AGENT_ONLINE';
  end if;

  update public.conversations
  set agent_id = p_agent_id,
      agent_name = agent_label,
      updated_at = now()
  where id = p_id
    and status = 'active'
    and agent_id = auth.uid()
  returning * into result;

  if not found then
    raise exception 'NOT_ACTIVE';
  end if;

  return result;
end;
$$;

create or replace function public.create_agent(p_account text, p_password text, p_name text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_account text := lower(btrim(p_account));
  clean_name text := btrim(p_name);
  staff_email text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if clean_account !~ '^[a-z0-9]{4,20}$' or clean_account = 'supervisor' then
    raise exception 'INVALID_ACCOUNT';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  if char_length(clean_name) < 1 or char_length(clean_name) > 20 then
    raise exception 'INVALID_DISPLAY_NAME';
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

  update public.agent_profiles
  set display_name = clean_name, updated_at = now()
  where id = new_id;
end;
$$;

create or replace function public.update_agent_name(p_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_name text := btrim(p_name);
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(clean_name) < 1 or char_length(clean_name) > 20 then
    raise exception 'INVALID_DISPLAY_NAME';
  end if;

  if not exists (select 1 from public.agent_profiles where id = p_id) then
    raise exception 'NOT_FOUND';
  end if;

  update public.agent_profiles
  set display_name = clean_name, updated_at = now()
  where id = p_id;

  update public.conversations
  set agent_name = clean_name
  where agent_id = p_id
    and status = 'active';
end;
$$;

create or replace function public.reset_agent_password(p_id uuid, p_password text)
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

  if not exists (select 1 from public.agent_profiles where id = p_id) then
    raise exception 'NOT_FOUND';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.set_agent_disabled(p_id uuid, p_disabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if not exists (select 1 from public.agent_profiles where id = p_id) then
    raise exception 'NOT_FOUND';
  end if;

  update public.agent_profiles
  set disabled = p_disabled,
      is_online = case when p_disabled then false else is_online end,
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.save_site_settings(p_title text, p_welcome text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_title text := btrim(p_title);
  clean_welcome text := btrim(coalesce(p_welcome, ''));
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(clean_title) < 1 or char_length(clean_title) > 40 then
    raise exception 'INVALID_TITLE';
  end if;

  if char_length(clean_welcome) > 200 then
    raise exception 'INVALID_WELCOME';
  end if;

  insert into public.site_settings (id, page_title, welcome_text, updated_at)
  values (1, clean_title, clean_welcome, now())
  on conflict (id) do update
  set page_title = excluded.page_title,
      welcome_text = excluded.welcome_text,
      updated_at = now();
end;
$$;

revoke all on function public.create_agent(text, text, text) from public;
revoke all on function public.update_agent_name(uuid, text) from public;
revoke all on function public.reset_agent_password(uuid, text) from public;
revoke all on function public.set_agent_disabled(uuid, boolean) from public;
revoke all on function public.save_site_settings(text, text) from public;

grant execute on function public.create_agent(text, text, text) to authenticated;
grant execute on function public.update_agent_name(uuid, text) to authenticated;
grant execute on function public.reset_agent_password(uuid, text) to authenticated;
grant execute on function public.set_agent_disabled(uuid, boolean) to authenticated;
grant execute on function public.save_site_settings(text, text) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'site_settings'
  ) then
    alter publication supabase_realtime add table public.site_settings;
  end if;
end;
$$;
