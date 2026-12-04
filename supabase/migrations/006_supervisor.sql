-- 006_supervisor.sql
-- 执行顺序：第 6 个。先执行 001 到 005。
-- 可以重复执行。
--
-- 监管账号 supervisor，密码 aa2222。
-- 监管可以看全部会话，并改写客户看到的客服文字。
-- 客服发出的原文留在 messages.body，客服界面只读原文。
-- 客户看到的改写存在 message_customer_text，客服读不到这张表。

create table if not exists public.supervisor_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  account text not null unique,
  created_at timestamptz not null default now()
);

alter table public.supervisor_profiles enable row level security;

drop policy if exists "supervisor reads own profile" on public.supervisor_profiles;

create policy "supervisor reads own profile"
  on public.supervisor_profiles
  for select
  to authenticated
  using (id = auth.uid());

grant select on public.supervisor_profiles to authenticated;
revoke insert, update, delete on public.supervisor_profiles from anon, authenticated;

create or replace function public.handle_new_agent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is null then
    return new;
  end if;

  if new.email ilike 'supervisor@staff.local' then
    insert into public.supervisor_profiles (id, account)
    values (new.id, 'supervisor')
    on conflict (id) do nothing;
    return new;
  end if;

  insert into public.agent_profiles (id, account)
  values (
    new.id,
    case
      when new.email ilike '%@staff.local' then split_part(new.email, '@', 1)
      else new.email
    end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

select public.seed_staff_account('supervisor', 'aa2222');

insert into public.supervisor_profiles (id, account)
select id, 'supervisor'
from auth.users
where email = 'supervisor@staff.local'
on conflict (id) do nothing;

delete from public.agent_profiles
where id in (
  select id from auth.users where email = 'supervisor@staff.local'
);

create table if not exists public.message_customer_text (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body text not null,
  updated_at timestamptz not null default now(),
  constraint message_customer_text_length check (char_length(btrim(body)) between 1 and 2000)
);

alter table public.message_customer_text enable row level security;
alter table public.message_customer_text replica identity full;

drop policy if exists "visitor reads own customer text" on public.message_customer_text;
drop policy if exists "supervisor reads customer text" on public.message_customer_text;

create policy "visitor reads own customer text"
  on public.message_customer_text
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = message_customer_text.message_id
        and c.visitor_id = auth.uid()
    )
  );

create policy "supervisor reads customer text"
  on public.message_customer_text
  for select
  to authenticated
  using (
    exists (select 1 from public.supervisor_profiles s where s.id = auth.uid())
  );

grant select on public.message_customer_text to authenticated;
revoke insert, update, delete on public.message_customer_text from anon, authenticated;

drop policy if exists "supervisors read conversations" on public.conversations;

create policy "supervisors read conversations"
  on public.conversations
  for select
  to authenticated
  using (
    exists (select 1 from public.supervisor_profiles s where s.id = auth.uid())
  );

drop policy if exists "supervisors read messages" on public.messages;

create policy "supervisors read messages"
  on public.messages
  for select
  to authenticated
  using (
    exists (select 1 from public.supervisor_profiles s where s.id = auth.uid())
  );

drop policy if exists "supervisors read chat images" on storage.objects;

create policy "supervisors read chat images"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'chat-images'
    and exists (select 1 from public.supervisor_profiles s where s.id = auth.uid())
  );

create or replace function public.supervise_agent_message(p_id uuid, p_body text)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.messages;
  clean text;
begin
  if not exists (select 1 from public.supervisor_profiles where id = auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  clean := btrim(p_body);
  if char_length(clean) < 1 or char_length(clean) > 2000 then
    raise exception 'INVALID_BODY';
  end if;

  select *
  into result
  from public.messages
  where id = p_id
    and sender_role = 'agent'
    and image_path is null
    and body is not null;

  if not found then
    raise exception 'CANNOT_SUPERVISE';
  end if;

  if clean = btrim(result.body) then
    delete from public.message_customer_text where message_id = p_id;
    return result;
  end if;

  insert into public.message_customer_text (message_id, body)
  values (p_id, clean)
  on conflict (message_id) do update
  set body = excluded.body,
      updated_at = now();

  return result;
end;
$$;

revoke all on function public.supervise_agent_message(uuid, text) from public;
grant execute on function public.supervise_agent_message(uuid, text) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_customer_text'
  ) then
    alter publication supabase_realtime add table public.message_customer_text;
  end if;
end $$;
