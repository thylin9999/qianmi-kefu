-- 018_agent_delete_chats.sql
-- 执行顺序：第 18 个。先执行 001 到 017。
-- 可以重复执行。
--
-- 总控按客服开关「删除会话」。默认关。开了才能删待接待或自己接待中的会话。

alter table public.agent_profiles
  add column if not exists can_delete_chats boolean not null default false;

create or replace function public.set_agent_can_delete_chats(p_id uuid, p_allowed boolean)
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
  set can_delete_chats = coalesce(p_allowed, false),
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.delete_conversation(p_id uuid)
returns void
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

  if not exists (
    select 1
    from public.agent_profiles
    where id = auth.uid()
      and can_delete_chats
  ) then
    raise exception 'CANNOT_DELETE_CHATS';
  end if;

  if not exists (
    select 1
    from public.conversations
    where id = p_id
      and (status = 'waiting' or agent_id = auth.uid())
  ) then
    raise exception 'NOT_FOUND';
  end if;

  delete from public.conversations
  where id = p_id;
end;
$$;

drop policy if exists "chat images delete" on storage.objects;

create policy "chat images delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'chat-images'
    and exists (
      select 1
      from public.conversations c
      join public.agent_profiles p on p.id = auth.uid()
      where c.id::text = (storage.foldername(name))[1]
        and p.can_delete_chats
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
  );

revoke all on function public.set_agent_can_delete_chats(uuid, boolean) from public;
grant execute on function public.set_agent_can_delete_chats(uuid, boolean) to authenticated;