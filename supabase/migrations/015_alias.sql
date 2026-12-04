-- 015_alias.sql
-- 执行顺序：第 15 个。先执行 001 到 014。
-- 可以重复执行。
--
-- 客服给客户起的内部称呼。快捷回复里的 {称呼} 用这个名字。
-- 同一 IP 今天有过会话或消息的次数，只返回数字。

alter table public.conversations
  add column if not exists alias_name text;

alter table public.conversations
  drop constraint if exists conversations_alias_name_length;

alter table public.conversations
  add constraint conversations_alias_name_length
  check (alias_name is null or char_length(alias_name) between 1 and 20);

create or replace function public.set_conversation_alias(p_id uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_name text := nullif(btrim(coalesce(p_name, '')), '');
  saved text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'NO_PROFILE';
  end if;

  if clean_name is not null and char_length(clean_name) > 20 then
    raise exception 'INVALID_ALIAS';
  end if;

  update public.conversations
  set alias_name = clean_name
  where id = p_id
    and (status = 'waiting' or agent_id = auth.uid())
  returning alias_name into saved;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  return saved;
end;
$$;

create or replace function public.visitor_ip_visits(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  target_ip text;
  total integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'NO_PROFILE';
  end if;

  select nullif(btrim(visitor_info->>'ip'), '')
  into target_ip
  from public.conversations
  where id = p_id
    and (status = 'waiting' or agent_id = auth.uid());

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if target_ip is null then
    return 0;
  end if;

  select count(*)::integer
  into total
  from public.conversations
  where nullif(btrim(visitor_info->>'ip'), '') = target_ip
    and (
      (created_at at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date
      or exists (
        select 1
        from public.messages
        where messages.conversation_id = conversations.id
          and (messages.created_at at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date
      )
    );

  return coalesce(total, 0);
end;
$$;

revoke all on function public.set_conversation_alias(uuid, text) from public;
revoke all on function public.visitor_ip_visits(uuid) from public;
grant execute on function public.set_conversation_alias(uuid, text) to authenticated;
grant execute on function public.visitor_ip_visits(uuid) to authenticated;

drop view if exists public.conversation_inbox;

create view public.conversation_inbox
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
  c.visitor_info,
  c.accepted_at,
  c.transfer_from,
  c.transfer_note,
  c.pinned_at,
  c.alias_name
from public.conversations c
left join lateral (
  select body, image_path, sender_role, created_at
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true;

grant select on public.conversation_inbox to authenticated;

notify pgrst, 'reload schema';
