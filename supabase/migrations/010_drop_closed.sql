-- 010_drop_closed.sql
-- 执行顺序：第 10 个。先执行 001 到 009。
-- 可以重复执行。
--
-- 会话不再结束。只保留待接待和接待中。

alter table public.conversations
  drop constraint if exists conversations_status_check;

alter table public.conversations
  add constraint conversations_status_check
  check (status in ('waiting', 'active'));

drop function if exists public.close_conversation(uuid);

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

drop policy if exists "participants send messages" on public.messages;

create policy "participants send messages"
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and (
          (
            c.visitor_id = auth.uid()
            and sender_role = 'visitor'
            and c.status in ('waiting', 'active')
          )
          or (
            c.agent_id = auth.uid()
            and sender_role = 'agent'
            and c.status = 'active'
          )
        )
    )
  );

drop policy if exists "chat images upload" on storage.objects;

create policy "chat images upload"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'chat-images'
    and exists (
      select 1
      from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (
          c.visitor_id = auth.uid()
          or (c.agent_id = auth.uid() and c.status = 'active')
        )
    )
  );
