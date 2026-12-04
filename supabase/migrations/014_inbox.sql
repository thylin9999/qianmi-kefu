-- 014_inbox.sql
-- 执行顺序：第 14 个。先执行 001 到 013。
-- 可以重复执行。
--
-- 待接待显示等待时长，接待中显示接入时长。
-- 转接可以附一句话，并记下是谁转来的。置顶只作用于当前客服正在接待的会话。

alter table public.conversations
  add column if not exists accepted_at timestamptz;

alter table public.conversations
  add column if not exists transfer_from text;

alter table public.conversations
  add column if not exists transfer_note text;

alter table public.conversations
  add column if not exists pinned_at timestamptz;

alter table public.conversations
  drop constraint if exists conversations_transfer_from_length;

alter table public.conversations
  add constraint conversations_transfer_from_length
  check (transfer_from is null or char_length(transfer_from) between 1 and 40);

alter table public.conversations
  drop constraint if exists conversations_transfer_note_length;

alter table public.conversations
  add constraint conversations_transfer_note_length
  check (transfer_note is null or char_length(transfer_note) between 1 and 200);

update public.conversations as conversation
set accepted_at = reception.started_at
from (
  select distinct on (conversation_id) conversation_id, started_at
  from public.agent_receptions
  order by conversation_id, started_at desc
) as reception
where conversation.id = reception.conversation_id
  and conversation.status = 'active'
  and conversation.accepted_at is null;

update public.conversations
set accepted_at = updated_at
where status = 'active'
  and accepted_at is null;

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
      accepted_at = now(),
      transfer_from = null,
      transfer_note = null,
      pinned_at = null,
      updated_at = now()
  where id = p_id and status = 'waiting'
  returning * into result;

  if not found then
    raise exception 'NOT_WAITING';
  end if;

  insert into public.agent_receptions (agent_id, conversation_id)
  values (auth.uid(), p_id);

  return result;
end;
$$;

drop function if exists public.transfer_conversation(uuid, uuid);

create or replace function public.transfer_conversation(p_id uuid, p_agent_id uuid, p_note text default '')
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
  agent_label text;
  from_account text;
  clean_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'NO_PROFILE';
  end if;

  if clean_note is not null and char_length(clean_note) > 200 then
    raise exception 'INVALID_NOTE';
  end if;

  select account
  into from_account
  from public.agent_profiles
  where id = auth.uid();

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
      accepted_at = now(),
      transfer_from = from_account,
      transfer_note = clean_note,
      pinned_at = null,
      updated_at = now()
  where id = p_id
    and status = 'active'
    and agent_id = auth.uid()
  returning * into result;

  if not found then
    raise exception 'NOT_ACTIVE';
  end if;

  insert into public.agent_receptions (agent_id, conversation_id)
  values (p_agent_id, p_id);

  return result;
end;
$$;

create or replace function public.set_conversation_pin(p_id uuid, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'NO_PROFILE';
  end if;

  update public.conversations
  set pinned_at = case when p_pinned then now() else null end
  where id = p_id
    and status = 'active'
    and agent_id = auth.uid();

  if not found then
    raise exception 'NOT_PINNABLE';
  end if;
end;
$$;

revoke all on function public.transfer_conversation(uuid, uuid, text) from public;
revoke all on function public.set_conversation_pin(uuid, boolean) from public;
grant execute on function public.transfer_conversation(uuid, uuid, text) to authenticated;
grant execute on function public.set_conversation_pin(uuid, boolean) to authenticated;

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
  c.pinned_at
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
