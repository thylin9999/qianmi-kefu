-- 003_messages_images.sql
-- 执行顺序：第 3 个。先执行 001，再执行 002。
-- 可以重复执行。
--
-- 图片放在私有 Storage 桶 chat-images。浏览器只使用 anon key，
-- 能否读写由会话权限决定。

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  sender_role text not null check (sender_role in ('visitor', 'agent')),
  body text,
  image_path text,
  image_name text,
  image_type text,
  image_size integer,
  created_at timestamptz not null default now(),
  constraint messages_payload check (
    (
      image_path is null
      and body is not null
      and char_length(btrim(body)) between 1 and 2000
    )
    or (
      body is null
      and image_path is not null
      and image_size is not null
      and image_size between 1 and 5242880
      and image_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
      and image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$'
      and split_part(image_path, '/', 1) = conversation_id::text
    )
  )
);

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);

alter table public.messages enable row level security;

drop policy if exists "conversation participants read messages" on public.messages;
drop policy if exists "participants send messages" on public.messages;

create policy "conversation participants read messages"
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.visitor_id = auth.uid()
          or (
            exists (select 1 from public.agent_profiles p where p.id = auth.uid())
            and (c.status = 'waiting' or c.agent_id = auth.uid())
          )
        )
    )
  );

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
        and c.status <> 'closed'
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

revoke update, delete on public.messages from anon, authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.conversations to authenticated;
grant select on public.agent_profiles to authenticated;

create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists messages_touch_conversation on public.messages;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row
  execute function public.touch_conversation_on_message();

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
  lm.created_at as last_message_at
from public.conversations c
left join lateral (
  select body, image_path, sender_role, created_at
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true;

grant select on public.conversation_inbox to authenticated;

alter table public.messages replica identity full;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-images',
  'chat-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat images read" on storage.objects;
drop policy if exists "chat images upload" on storage.objects;

create policy "chat images read"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'chat-images'
    and exists (
      select 1
      from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (
          c.visitor_id = auth.uid()
          or (
            exists (select 1 from public.agent_profiles p where p.id = auth.uid())
            and (c.status = 'waiting' or c.agent_id = auth.uid())
          )
        )
    )
  );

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
        and c.status <> 'closed'
        and (
          c.visitor_id = auth.uid()
          or (c.agent_id = auth.uid() and c.status = 'active')
        )
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
