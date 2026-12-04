-- 017_visitor_bans.sql
-- 执行顺序：第 17 个。先执行 001 到 016。
-- 可以重复执行。
--
-- 总控按 IP 查看进线访客，并封禁不想再进线的 IP。
-- 公网请求头里的 IP 优先于客户端上报的 IP。封禁后不能新建会话，也不能再发消息。
-- 已有会话保留，不删除。

create table if not exists public.banned_ips (
  ip text primary key,
  created_at timestamptz not null default now(),
  constraint banned_ips_ip_length check (char_length(btrim(ip)) between 1 and 80)
);

alter table public.banned_ips enable row level security;

revoke all on table public.banned_ips from public, anon, authenticated;

create or replace function public.is_private_ip(p_ip text)
returns boolean
language sql
immutable
as $$
  select p_ip is null
    or btrim(p_ip) = ''
    or p_ip = '::1'
    or p_ip like '127.%'
    or p_ip like '10.%'
    or p_ip like '192.168.%'
    or p_ip like '169.254.%'
    or p_ip ~ '^172\.(1[6-9]|2[0-9]|3[0-1])\.'
    or p_ip like 'fc%'
    or p_ip like 'fd%'
    or p_ip like 'fe80:%';
$$;

create or replace function public.request_client_ip()
returns text
language plpgsql
stable
as $$
declare
  raw text := current_setting('request.headers', true);
  headers json;
  forwarded text;
begin
  if raw is null or btrim(raw) = '' then
    return null;
  end if;

  begin
    headers := raw::json;
  exception when others then
    return null;
  end;

  forwarded := coalesce(headers->>'x-forwarded-for', headers->>'x-real-ip');
  return nullif(left(btrim(split_part(coalesce(forwarded, ''), ',', 1)), 80), '');
end;
$$;

create or replace function public.line_ip(p_ip text)
returns text
language plpgsql
stable
as $$
declare
  header_ip text := public.request_client_ip();
  given_ip text := nullif(left(btrim(coalesce(p_ip, '')), 80), '');
begin
  if header_ip is not null and not public.is_private_ip(header_ip) then
    return header_ip;
  end if;

  return given_ip;
end;
$$;

create or replace function public.ip_is_banned(p_ip text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_ip is not null
    and btrim(p_ip) <> ''
    and exists (
      select 1
      from public.banned_ips
      where ip = btrim(p_ip)
    );
$$;

revoke all on function public.is_private_ip(text) from public, anon, authenticated;
revoke all on function public.request_client_ip() from public, anon, authenticated;
revoke all on function public.line_ip(text) from public, anon, authenticated;
revoke all on function public.ip_is_banned(text) from public, anon, authenticated;

create or replace function public.my_line_blocked(p_ip text default '')
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  clean_ip text := public.line_ip(p_ip);
begin
  if public.ip_is_banned(clean_ip) then
    return true;
  end if;

  if auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.conversations
    where visitor_id = auth.uid()
      and public.ip_is_banned(nullif(btrim(visitor_info->>'ip'), ''))
  );
end;
$$;

revoke all on function public.my_line_blocked(text) from public;
grant execute on function public.my_line_blocked(text) to anon, authenticated;

drop function if exists public.create_conversation(text);

create or replace function public.create_conversation(p_name text, p_ip text default '')
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
  clean_name text;
  clean_ip text := public.line_ip(p_ip);
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if exists (select 1 from public.agent_profiles where id = auth.uid()) then
    raise exception 'AGENT_CANNOT_START';
  end if;

  if public.ip_is_banned(clean_ip) then
    raise exception 'IP_BANNED';
  end if;

  clean_name := btrim(p_name);
  if char_length(clean_name) < 1 or char_length(clean_name) > 40 then
    raise exception 'INVALID_NAME';
  end if;

  select *
  into result
  from public.conversations
  where visitor_id = auth.uid()
  order by created_at desc
  limit 1;

  if found then
    if public.ip_is_banned(nullif(btrim(result.visitor_info->>'ip'), '')) then
      raise exception 'IP_BANNED';
    end if;

    return result;
  end if;

  insert into public.conversations (visitor_id, visitor_name, status, agent_id, visitor_info)
  values (
    auth.uid(),
    clean_name,
    'waiting',
    null,
    case
      when clean_ip is null then '{}'::jsonb
      else jsonb_build_object('ip', clean_ip)
    end
  )
  returning * into result;

  return result;
end;
$$;

revoke all on function public.create_conversation(text, text) from public;
grant execute on function public.create_conversation(text, text) to authenticated;

create or replace function public.save_visitor_info(p_id uuid, p_info jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if p_info is null or jsonb_typeof(p_info) <> 'object' then
    raise exception 'INVALID_BODY';
  end if;

  if not exists (
    select 1
    from public.conversations
    where id = p_id
      and visitor_id = auth.uid()
  ) then
    raise exception 'NOT_FOUND';
  end if;

  if public.ip_is_banned(public.line_ip(p_info->>'ip')) then
    raise exception 'IP_BANNED';
  end if;

  update public.conversations
  set visitor_info = jsonb_strip_nulls(jsonb_build_object(
    'ip', nullif(left(btrim(coalesce(p_info->>'ip', '')), 80), ''),
    'region', nullif(left(btrim(coalesce(p_info->>'region', '')), 120), ''),
    'page_url', nullif(left(btrim(coalesce(p_info->>'page_url', '')), 500), ''),
    'referrer', nullif(left(btrim(coalesce(p_info->>'referrer', '')), 500), ''),
    'browser', nullif(left(btrim(coalesce(p_info->>'browser', '')), 80), ''),
    'os', nullif(left(btrim(coalesce(p_info->>'os', '')), 80), ''),
    'language', nullif(left(btrim(coalesce(p_info->>'language', '')), 40), ''),
    'timezone', nullif(left(btrim(coalesce(p_info->>'timezone', '')), 80), ''),
    'screen', nullif(left(btrim(coalesce(p_info->>'screen', '')), 40), ''),
    'viewport', nullif(left(btrim(coalesce(p_info->>'viewport', '')), 40), ''),
    'device', nullif(left(btrim(coalesce(p_info->>'device', '')), 20), '')
  ))
  where id = p_id;
end;
$$;

create or replace function public.reject_banned_visitor_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  stored_ip text;
begin
  if new.sender_role is distinct from 'visitor' then
    return new;
  end if;

  select nullif(btrim(visitor_info->>'ip'), '')
  into stored_ip
  from public.conversations
  where id = new.conversation_id;

  if public.ip_is_banned(public.line_ip(stored_ip)) then
    raise exception 'IP_BANNED';
  end if;

  return new;
end;
$$;

drop trigger if exists reject_banned_visitor_message on public.messages;

create trigger reject_banned_visitor_message
  before insert on public.messages
  for each row
  execute function public.reject_banned_visitor_message();

create or replace function public.control_visitors()
returns table (
  ip text,
  visitor_name text,
  region text,
  device text,
  browser text,
  visit_count bigint,
  message_count bigint,
  waiting_count bigint,
  active_count bigint,
  last_seen timestamptz,
  agent_name text,
  banned boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  return query
  with visits as (
    select
      c.visitor_id,
      c.visitor_name,
      c.status,
      c.agent_name,
      c.created_at,
      nullif(btrim(c.visitor_info->>'ip'), '') as ip,
      nullif(btrim(c.visitor_info->>'region'), '') as region,
      nullif(btrim(c.visitor_info->>'device'), '') as device,
      nullif(btrim(c.visitor_info->>'browser'), '') as browser
    from public.conversations c
  ),
  grouped as (
    select
      v.ip,
      case when v.ip is null then v.visitor_id else null end as visitor_key,
      (array_agg(v.visitor_name order by v.created_at desc))[1] as visitor_name,
      (array_agg(v.region order by v.created_at desc) filter (where v.region is not null))[1] as region,
      (array_agg(v.device order by v.created_at desc) filter (where v.device is not null))[1] as device,
      (array_agg(v.browser order by v.created_at desc) filter (where v.browser is not null))[1] as browser,
      count(*)::bigint as visit_count,
      count(*) filter (where v.status = 'waiting')::bigint as waiting_count,
      count(*) filter (where v.status = 'active')::bigint as active_count,
      max(v.created_at) as last_seen,
      (array_agg(v.agent_name order by v.created_at desc) filter (where v.agent_name is not null and btrim(v.agent_name) <> ''))[1] as agent_name,
      coalesce(bool_or(public.ip_is_banned(v.ip)), false) as banned
    from visits v
    group by v.ip, case when v.ip is null then v.visitor_id else null end
  )
  select
    g.ip,
    g.visitor_name,
    g.region,
    g.device,
    g.browser,
    g.visit_count,
    (
      select count(*)::bigint
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where nullif(btrim(c.visitor_info->>'ip'), '') is not distinct from g.ip
        and (
          g.ip is not null
          or c.visitor_id = g.visitor_key
        )
    ) as message_count,
    g.waiting_count,
    g.active_count,
    g.last_seen,
    g.agent_name,
    g.banned
  from grouped g
  order by g.last_seen desc;
end;
$$;

revoke all on function public.control_visitors() from public;
grant execute on function public.control_visitors() to authenticated;

create or replace function public.ban_visitor_ip(p_ip text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_ip text := btrim(coalesce(p_ip, ''));
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(clean_ip) < 1 or char_length(clean_ip) > 80 then
    raise exception 'INVALID_IP';
  end if;

  insert into public.banned_ips (ip)
  values (clean_ip)
  on conflict (ip) do nothing;
end;
$$;

create or replace function public.unban_visitor_ip(p_ip text)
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

  delete from public.banned_ips
  where ip = btrim(coalesce(p_ip, ''));
end;
$$;

revoke all on function public.ban_visitor_ip(text) from public;
revoke all on function public.unban_visitor_ip(text) from public;
grant execute on function public.ban_visitor_ip(text) to authenticated;
grant execute on function public.unban_visitor_ip(text) to authenticated;
