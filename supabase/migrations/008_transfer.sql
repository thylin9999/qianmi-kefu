-- 008_transfer.sql
-- 执行顺序：第 8 个。先执行 001 到 007。
-- 可以重复执行。
--
-- 多位客服可以同时在线。新客户进入待接待，由在线客服接入。
-- 正在接待的客服可以把同一段会话转给其他在线客服，消息留在原会话里。

drop index if exists public.agent_profiles_only_one_online;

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

  update public.agent_profiles
  set is_online = p_online, updated_at = now()
  where id = auth.uid();

  return p_online;
end;
$$;

create or replace function public.create_conversation(p_name text)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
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

  insert into public.conversations (visitor_id, visitor_name, status, agent_id)
  values (auth.uid(), clean_name, 'waiting', null)
  returning * into result;

  return result;
end;
$$;

drop function if exists public.list_online_agents();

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
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid()
  ) then
    raise exception 'NO_PROFILE';
  end if;

  if p_agent_id = auth.uid() or not exists (
    select 1 from public.agent_profiles
    where id = p_agent_id and is_online
  ) then
    raise exception 'NO_AGENT_ONLINE';
  end if;

  update public.conversations
  set agent_id = p_agent_id, updated_at = now()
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

revoke all on function public.list_online_agents() from public;
revoke all on function public.transfer_conversation(uuid, uuid) from public;
grant execute on function public.list_online_agents() to authenticated;
grant execute on function public.transfer_conversation(uuid, uuid) to authenticated;
