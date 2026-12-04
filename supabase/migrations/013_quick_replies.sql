-- 013_quick_replies.sql
-- 执行顺序：第 13 个。先执行 001 到 012。
-- 可以重复执行。
--
-- 每个客服自己的快捷回复。只给本人读写，总控和客户看不到。

create table if not exists public.agent_quick_replies (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles (id) on delete cascade,
  body text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_quick_replies_body_length check (char_length(btrim(body)) between 1 and 200)
);

create index if not exists agent_quick_replies_agent_idx
  on public.agent_quick_replies (agent_id, sort_order, created_at);

alter table public.agent_quick_replies enable row level security;

drop policy if exists "agent reads own quick replies" on public.agent_quick_replies;
drop policy if exists "agent inserts own quick replies" on public.agent_quick_replies;
drop policy if exists "agent updates own quick replies" on public.agent_quick_replies;
drop policy if exists "agent deletes own quick replies" on public.agent_quick_replies;

create policy "agent reads own quick replies"
  on public.agent_quick_replies
  for select
  to authenticated
  using (agent_id = auth.uid());

create policy "agent inserts own quick replies"
  on public.agent_quick_replies
  for insert
  to authenticated
  with check (agent_id = auth.uid());

create policy "agent updates own quick replies"
  on public.agent_quick_replies
  for update
  to authenticated
  using (agent_id = auth.uid())
  with check (agent_id = auth.uid());

create policy "agent deletes own quick replies"
  on public.agent_quick_replies
  for delete
  to authenticated
  using (agent_id = auth.uid());

grant select, insert, update, delete on public.agent_quick_replies to authenticated;
revoke all on public.agent_quick_replies from anon;

create or replace function public.prepare_quick_reply()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.body = btrim(new.body);
  new.updated_at = now();

  if char_length(new.body) < 1 or char_length(new.body) > 200 then
    raise exception 'QUICK_REPLY_LENGTH';
  end if;

  if tg_op = 'INSERT' and (
    select count(*)
    from public.agent_quick_replies
    where agent_id = new.agent_id
  ) >= 30 then
    raise exception 'QUICK_REPLY_LIMIT';
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_quick_reply() from public;

drop trigger if exists agent_quick_replies_prepare on public.agent_quick_replies;

create trigger agent_quick_replies_prepare
  before insert or update on public.agent_quick_replies
  for each row
  execute function public.prepare_quick_reply();

notify pgrst, 'reload schema';
