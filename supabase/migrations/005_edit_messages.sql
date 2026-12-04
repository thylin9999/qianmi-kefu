-- 005_edit_messages.sql
-- 执行顺序：第 5 个。先执行 001 到 004。
-- 可以重复执行。
--
-- 正在接待这场会话的客服可以修改文字消息，包括客户发的。
-- 图片消息不能改。客户页面会通过实时订阅看到新内容。

alter table public.messages
  add column if not exists edited_at timestamptz;

create or replace function public.edit_message(p_id uuid, p_body text)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.messages;
  clean text;
begin
  if not exists (select 1 from public.agent_profiles where id = auth.uid()) then
    raise exception 'NO_PROFILE';
  end if;

  clean := btrim(p_body);
  if char_length(clean) < 1 or char_length(clean) > 2000 then
    raise exception 'INVALID_BODY';
  end if;

  update public.messages as m
  set body = clean,
      edited_at = now()
  from public.conversations as c
  where m.id = p_id
    and c.id = m.conversation_id
    and c.agent_id = auth.uid()
    and c.status = 'active'
    and m.image_path is null
    and m.body is not null
  returning m.* into result;

  if not found then
    raise exception 'CANNOT_EDIT';
  end if;

  update public.conversations
  set updated_at = now()
  where id = result.conversation_id;

  return result;
end;
$$;

revoke all on function public.edit_message(uuid, text) from public;
grant execute on function public.edit_message(uuid, text) to authenticated;
