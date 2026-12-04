-- 002_conversations.sql
-- 执行顺序：第 2 个。先执行 001_agent_profiles.sql。
-- 可以重复执行。
--
-- 一个在线客服可以同时接待多个客户。
-- 客服下线只改在线状态，不删除、不转移已有会话。

alter table public.agent_profiles
  add column if not exists is_online boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists agent_profiles_only_one_online
  on public.agent_profiles (is_online)
  where is_online;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references auth.users (id) on delete cascade,
  visitor_name text not null,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'closed')),
  agent_id uuid references public.agent_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_name_length check (char_length(btrim(visitor_name)) between 1 and 40)
);

create index if not exists conversations_visitor_created_idx
  on public.conversations (visitor_id, created_at desc);

create index if not exists conversations_status_updated_idx
  on public.conversations (status, updated_at desc);

create index if not exists conversations_agent_status_idx
  on public.conversations (agent_id, status);

alter table public.conversations enable row level security;

drop policy if exists "conversation participants read" on public.conversations;

create policy "conversation participants read"
  on public.conversations
  for select
  to authenticated
  using (
    visitor_id = auth.uid()
    or (
      exists (select 1 from public.agent_profiles where id = auth.uid())
      and (status = 'waiting' or agent_id = auth.uid())
    )
  );

revoke insert, update, delete on public.conversations from anon, authenticated;
revoke insert, update, delete on public.agent_profiles from anon, authenticated;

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

  lock table public.agent_profiles in row exclusive mode;

  if p_online then
    update public.agent_profiles
    set is_online = false, updated_at = now()
    where id <> auth.uid() and is_online;
  end if;

  update public.agent_profiles
  set is_online = p_online, updated_at = now()
  where id = auth.uid();

  return p_online;
end;
$$;

create or replace function public.agent_is_available()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.agent_profiles where is_online
  );
$$;

create or replace function public.create_conversation(p_name text)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
  online_agent uuid;
  clean_name text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if exists (select 1 from public.agent_profiles where id = auth.uid()) then
    raise exception 'AGENT_CANNOT_START';
  end if;

  clean_name := btrim(p_name);
  if char_length(clean_name) < 1 or char_length(clean_name) > 40 then
    raise exception 'INVALID_NAME';
  end if;

  select *
  into result
  from public.conversations
  where visitor_id = auth.uid()
    and status <> 'closed'
  order by created_at desc
  limit 1;

  if found then
    return result;
  end if;

  select id
  into online_agent
  from public.agent_profiles
  where is_online
  limit 1;

  insert into public.conversations (visitor_id, visitor_name, status, agent_id)
  values (
    auth.uid(),
    clean_name,
    case when online_agent is null then 'waiting' else 'active' end,
    online_agent
  )
  returning * into result;

  return result;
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
begin
  if not exists (
    select 1 from public.agent_profiles
    where id = auth.uid() and is_online
  ) then
    raise exception 'OFFLINE';
  end if;

  update public.conversations
  set status = 'active', agent_id = auth.uid(), updated_at = now()
  where id = p_id and status = 'waiting'
  returning * into result;

  if not found then
    raise exception 'NOT_WAITING';
  end if;

  return result;
end;
$$;

create or replace function public.close_conversation(p_id uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
begin
  update public.conversations
  set status = 'closed', updated_at = now()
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

revoke all on function public.set_my_online(boolean) from public;
revoke all on function public.agent_is_available() from public;
revoke all on function public.create_conversation(text) from public;
revoke all on function public.accept_conversation(uuid) from public;
revoke all on function public.close_conversation(uuid) from public;

grant execute on function public.set_my_online(boolean) to authenticated;
grant execute on function public.agent_is_available() to anon, authenticated;
grant execute on function public.create_conversation(text) to authenticated;
grant execute on function public.accept_conversation(uuid) to authenticated;
grant execute on function public.close_conversation(uuid) to authenticated;

alter table public.conversations replica identity full;
alter table public.agent_profiles replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'agent_profiles'
  ) then
    alter publication supabase_realtime add table public.agent_profiles;
  end if;
end $$;
