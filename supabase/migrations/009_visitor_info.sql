-- 009_visitor_info.sql
-- 执行顺序：第 9 个。先执行 001 到 008。
-- 可以重复执行。
--
-- 客户进线时记下 IP、访问地址、来源、设备和大致地区。
-- 只有这段会话的客户能写入，客服通过原来的会话权限读取。

alter table public.conversations
  add column if not exists visitor_info jsonb not null default '{}'::jsonb;

create or replace view public.conversation_inbox
with (security_invoker = true) as
select
  c.id,
  c.visitor_id,
  c.visitor_name,
  c.status,
  c.agent_id,
  c.created_at,
  c.updated_at,
  lm.body as last_body,
  lm.image_path as last_image_path,
  lm.sender_role as last_sender_role,
  lm.created_at as last_message_at,
  c.visitor_info
from public.conversations c
left join lateral (
  select body, image_path, sender_role, created_at
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true;

grant select on public.conversation_inbox to authenticated;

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
      and status <> 'closed'
  ) then
    raise exception 'NOT_FOUND';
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

revoke all on function public.save_visitor_info(uuid, jsonb) from public;
grant execute on function public.save_visitor_info(uuid, jsonb) to authenticated;
