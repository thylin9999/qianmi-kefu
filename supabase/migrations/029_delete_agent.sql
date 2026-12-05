-- 029_delete_agent.sql
-- 总控可删除客服账号。聊天记录保留，正在接待的客户回到待接待。

alter table public.messages drop constraint if exists messages_sender_id_fkey;

alter table public.messages
  alter column sender_id drop not null;

alter table public.messages
  add constraint messages_sender_id_fkey
  foreign key (sender_id) references auth.users (id) on delete set null;

create or replace function public.delete_agent(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_control_operator(auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if not exists (select 1 from public.agent_profiles where id = p_id) then
    raise exception 'AGENT_NOT_FOUND';
  end if;

  update public.conversations
  set status = 'waiting',
      agent_id = null,
      agent_name = null,
      pinned_at = null,
      updated_at = now()
  where agent_id = p_id
    and status = 'active';

  begin
    execute 'update storage.objects set owner = null where owner = $1' using p_id;
  exception
    when undefined_table or undefined_column then
      null;
  end;

  begin
    execute 'update storage.objects set owner_id = null where owner_id = $1' using p_id::text;
  exception
    when undefined_table or undefined_column then
      null;
  end;

  delete from auth.users where id = p_id;
end;
$$;

revoke all on function public.delete_agent(uuid) from public;
grant execute on function public.delete_agent(uuid) to authenticated;
