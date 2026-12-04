-- 007_delete_conversation.sql
-- 执行顺序：第 7 个。先执行 001 到 006。
-- 可以重复执行。
--
-- 客服可以删除自己能看到的会话：待接待，或分配给自己的接待中、已结束。
-- 会话和消息一起删除。图片由客服端先通过 Storage API 删掉。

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

revoke all on function public.delete_conversation(uuid) from public;
grant execute on function public.delete_conversation(uuid) to authenticated;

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
      where c.id::text = (storage.foldername(name))[1]
        and exists (select 1 from public.agent_profiles p where p.id = auth.uid())
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
  );
