-- 021_supervise_hold_and_overrides.sql
-- 监管延迟放行、客户/客服分视角文字与图片改写。

alter table public.messages
  add column if not exists released_to_visitor_at timestamptz not null default now();

alter table public.messages
  add column if not exists released_to_agent_at timestamptz not null default now();

alter table public.messages
  add column if not exists delivery_notified_visitor boolean not null default true;

alter table public.messages
  add column if not exists delivery_notified_agent boolean not null default true;

create table if not exists public.conversation_supervise_gate (
  conversation_id uuid primary key references public.conversations (id) on delete cascade,
  hold_visitor boolean not null default false,
  hold_agent boolean not null default false,
  auto_release_seconds integer not null default 60,
  updated_at timestamptz not null default now(),
  constraint conversation_supervise_gate_seconds check (auto_release_seconds between 5 and 300)
);

alter table public.conversation_supervise_gate enable row level security;

drop policy if exists "supervisor reads gate" on public.conversation_supervise_gate;

create policy "supervisor reads gate"
  on public.conversation_supervise_gate
  for select
  to authenticated
  using (exists (select 1 from public.supervisor_profiles s where s.id = auth.uid()));

revoke insert, update, delete on public.conversation_supervise_gate from anon, authenticated;
grant select on public.conversation_supervise_gate to authenticated;

alter table public.conversation_supervise_gate replica identity full;

create table if not exists public.message_agent_text (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body text not null,
  updated_at timestamptz not null default now(),
  constraint message_agent_text_length check (char_length(btrim(body)) between 1 and 2000)
);

alter table public.message_agent_text enable row level security;
alter table public.message_agent_text replica identity full;

drop policy if exists "agent reads agent text" on public.message_agent_text;
drop policy if exists "supervisor reads agent text" on public.message_agent_text;

create policy "agent reads agent text"
  on public.message_agent_text
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      join public.agent_profiles p on p.id = auth.uid()
      where m.id = message_agent_text.message_id
        and m.sender_role = 'visitor'
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
  );

create policy "supervisor reads agent text"
  on public.message_agent_text
  for select
  to authenticated
  using (exists (select 1 from public.supervisor_profiles s where s.id = auth.uid()));

grant select on public.message_agent_text to authenticated;
revoke insert, update, delete on public.message_agent_text from anon, authenticated;

create table if not exists public.message_customer_image (
  message_id uuid primary key references public.messages (id) on delete cascade,
  image_path text not null,
  image_name text,
  image_type text not null,
  image_size integer not null,
  updated_at timestamptz not null default now(),
  constraint message_customer_image_size check (image_size between 1 and 5242880),
  constraint message_customer_image_type check (
    image_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  )
);

alter table public.message_customer_image enable row level security;
alter table public.message_customer_image replica identity full;

drop policy if exists "visitor reads customer image" on public.message_customer_image;
drop policy if exists "supervisor reads customer image" on public.message_customer_image;

create policy "visitor reads customer image"
  on public.message_customer_image
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = message_customer_image.message_id
        and c.visitor_id = auth.uid()
    )
  );

create policy "supervisor reads customer image"
  on public.message_customer_image
  for select
  to authenticated
  using (exists (select 1 from public.supervisor_profiles s where s.id = auth.uid()));

grant select on public.message_customer_image to authenticated;
revoke insert, update, delete on public.message_customer_image from anon, authenticated;

create table if not exists public.message_agent_image (
  message_id uuid primary key references public.messages (id) on delete cascade,
  image_path text not null,
  image_name text,
  image_type text not null,
  image_size integer not null,
  updated_at timestamptz not null default now(),
  constraint message_agent_image_size check (image_size between 1 and 5242880),
  constraint message_agent_image_type check (
    image_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  )
);

alter table public.message_agent_image enable row level security;
alter table public.message_agent_image replica identity full;

drop policy if exists "agent reads agent image" on public.message_agent_image;
drop policy if exists "supervisor reads agent image" on public.message_agent_image;

create policy "agent reads agent image"
  on public.message_agent_image
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      join public.agent_profiles p on p.id = auth.uid()
      where m.id = message_agent_image.message_id
        and m.sender_role = 'visitor'
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
  );

create policy "supervisor reads agent image"
  on public.message_agent_image
  for select
  to authenticated
  using (exists (select 1 from public.supervisor_profiles s where s.id = auth.uid()));

grant select on public.message_agent_image to authenticated;
revoke insert, update, delete on public.message_agent_image from anon, authenticated;

drop policy if exists "conversation participants read messages" on public.messages;
drop policy if exists "visitors read released messages" on public.messages;
drop policy if exists "agents read released messages" on public.messages;

create policy "visitors read released messages"
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and c.visitor_id = auth.uid()
    )
    and (
      (sender_role = 'visitor' and sender_id = auth.uid())
      or (sender_role = 'agent' and released_to_visitor_at <= now())
    )
  );

create policy "agents read released messages"
  on public.messages
  for select
  to authenticated
  using (
    exists (select 1 from public.agent_profiles p where p.id = auth.uid())
    and exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and (c.status = 'waiting' or c.agent_id = auth.uid())
    )
    and (
      sender_role = 'agent'
      or (sender_role = 'visitor' and released_to_agent_at <= now())
    )
  );

create or replace function public.apply_supervise_hold_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  gate public.conversation_supervise_gate%rowtype;
  delay_seconds integer := 60;
begin
  select *
  into gate
  from public.conversation_supervise_gate
  where conversation_id = new.conversation_id;

  if found then
    delay_seconds := gate.auto_release_seconds;
  end if;

  new.released_to_visitor_at := now();
  new.released_to_agent_at := now();
  new.delivery_notified_visitor := true;
  new.delivery_notified_agent := true;

  if new.sender_role = 'agent' then
    if found and gate.hold_visitor then
      new.released_to_visitor_at := now() + make_interval(secs => delay_seconds);
      new.delivery_notified_visitor := false;
    end if;
  elsif new.sender_role = 'visitor' then
    if found and gate.hold_agent then
      new.released_to_agent_at := now() + make_interval(secs => delay_seconds);
      new.delivery_notified_agent := false;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists messages_apply_supervise_hold on public.messages;

create trigger messages_apply_supervise_hold
  before insert on public.messages
  for each row
  execute function public.apply_supervise_hold_on_message();

create or replace function public.flush_message_releases()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  touched integer := 0;
  n integer;
begin
  update public.messages
  set delivery_notified_visitor = true
  where sender_role = 'agent'
    and not delivery_notified_visitor
    and released_to_visitor_at <= now();

  get diagnostics n = row_count;
  touched := touched + n;

  update public.messages
  set delivery_notified_agent = true
  where sender_role = 'visitor'
    and not delivery_notified_agent
    and released_to_agent_at <= now();

  get diagnostics n = row_count;
  touched := touched + n;

  return touched;
end;
$$;

revoke all on function public.flush_message_releases() from public;
grant execute on function public.flush_message_releases() to authenticated;

create or replace function public.supervise_set_gate(
  p_conversation_id uuid,
  p_hold_visitor boolean,
  p_hold_agent boolean,
  p_auto_release_seconds integer default 60
)
returns public.conversation_supervise_gate
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversation_supervise_gate;
  seconds integer;
begin
  if not exists (select 1 from public.supervisor_profiles where id = auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  seconds := coalesce(p_auto_release_seconds, 60);
  if seconds < 5 or seconds > 300 then
    raise exception 'INVALID_SECONDS';
  end if;

  insert into public.conversation_supervise_gate (
    conversation_id,
    hold_visitor,
    hold_agent,
    auto_release_seconds,
    updated_at
  )
  values (p_conversation_id, coalesce(p_hold_visitor, false), coalesce(p_hold_agent, false), seconds, now())
  on conflict (conversation_id) do update
  set hold_visitor = excluded.hold_visitor,
      hold_agent = excluded.hold_agent,
      auto_release_seconds = excluded.auto_release_seconds,
      updated_at = now()
  returning * into result;

  return result;
end;
$$;

revoke all on function public.supervise_set_gate(uuid, boolean, boolean, integer) from public;
grant execute on function public.supervise_set_gate(uuid, boolean, boolean, integer) to authenticated;

create or replace function public.supervise_release_pending(
  p_conversation_id uuid,
  p_target text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  released integer := 0;
  n integer;
begin
  if not exists (select 1 from public.supervisor_profiles where id = auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if p_target not in ('visitor', 'agent', 'both') then
    raise exception 'INVALID_TARGET';
  end if;

  if p_target in ('visitor', 'both') then
    update public.messages
    set released_to_visitor_at = now(),
        delivery_notified_visitor = true
    where conversation_id = p_conversation_id
      and sender_role = 'agent'
      and released_to_visitor_at > now();

    get diagnostics n = row_count;
    released := released + n;
  end if;

  if p_target in ('agent', 'both') then
    update public.messages
    set released_to_agent_at = now(),
        delivery_notified_agent = true
    where conversation_id = p_conversation_id
      and sender_role = 'visitor'
      and released_to_agent_at > now();

    get diagnostics n = row_count;
    released := released + n;
  end if;

  return released;
end;
$$;

revoke all on function public.supervise_release_pending(uuid, text) from public;
grant execute on function public.supervise_release_pending(uuid, text) to authenticated;

create or replace function public.supervise_release_message(p_message_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.messages;
begin
  if not exists (select 1 from public.supervisor_profiles where id = auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  update public.messages
  set released_to_visitor_at = now(),
      delivery_notified_visitor = true
  where id = p_message_id
    and sender_role = 'agent'
    and released_to_visitor_at > now()
  returning * into result;

  if found then
    return result;
  end if;

  update public.messages
  set released_to_agent_at = now(),
      delivery_notified_agent = true
  where id = p_message_id
    and sender_role = 'visitor'
    and released_to_agent_at > now()
  returning * into result;

  if not found then
    select * into result from public.messages where id = p_message_id;
  end if;

  return result;
end;
$$;

revoke all on function public.supervise_release_message(uuid) from public;
grant execute on function public.supervise_release_message(uuid) to authenticated;

create or replace function public.supervise_visitor_message(p_id uuid, p_body text)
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
    and sender_role = 'visitor'
    and image_path is null
    and body is not null;

  if not found then
    raise exception 'CANNOT_SUPERVISE';
  end if;

  if clean = btrim(result.body) then
    delete from public.message_agent_text where message_id = p_id;
    return result;
  end if;

  insert into public.message_agent_text (message_id, body)
  values (p_id, clean)
  on conflict (message_id) do update
  set body = excluded.body,
      updated_at = now();

  return result;
end;
$$;

revoke all on function public.supervise_visitor_message(uuid, text) from public;
grant execute on function public.supervise_visitor_message(uuid, text) to authenticated;

create or replace function public.supervise_message_image(
  p_id uuid,
  p_audience text,
  p_path text,
  p_name text,
  p_type text,
  p_size integer
)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.messages;
  clean_path text;
begin
  if not exists (select 1 from public.supervisor_profiles where id = auth.uid()) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if p_audience not in ('customer', 'agent') then
    raise exception 'INVALID_AUDIENCE';
  end if;

  clean_path := btrim(p_path);
  if clean_path = '' then
    raise exception 'INVALID_PATH';
  end if;

  if p_size is null or p_size < 1 or p_size > 5242880 then
    raise exception 'INVALID_SIZE';
  end if;

  if p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif') then
    raise exception 'INVALID_TYPE';
  end if;

  select *
  into result
  from public.messages
  where id = p_id
    and image_path is not null;

  if not found then
    raise exception 'CANNOT_SUPERVISE';
  end if;

  if p_audience = 'customer' and result.sender_role <> 'agent' then
    raise exception 'CANNOT_SUPERVISE';
  end if;

  if p_audience = 'agent' and result.sender_role <> 'visitor' then
    raise exception 'CANNOT_SUPERVISE';
  end if;

  if clean_path = result.image_path then
    if p_audience = 'customer' then
      delete from public.message_customer_image where message_id = p_id;
    else
      delete from public.message_agent_image where message_id = p_id;
    end if;
    return result;
  end if;

  if p_audience = 'customer' then
    insert into public.message_customer_image (message_id, image_path, image_name, image_type, image_size)
    values (p_id, clean_path, nullif(btrim(coalesce(p_name, '')), ''), p_type, p_size)
    on conflict (message_id) do update
    set image_path = excluded.image_path,
        image_name = excluded.image_name,
        image_type = excluded.image_type,
        image_size = excluded.image_size,
        updated_at = now();
  else
    insert into public.message_agent_image (message_id, image_path, image_name, image_type, image_size)
    values (p_id, clean_path, nullif(btrim(coalesce(p_name, '')), ''), p_type, p_size)
    on conflict (message_id) do update
    set image_path = excluded.image_path,
        image_name = excluded.image_name,
        image_type = excluded.image_type,
        image_size = excluded.image_size,
        updated_at = now();
  end if;

  return result;
end;
$$;

revoke all on function public.supervise_message_image(uuid, text, text, text, text, integer) from public;
grant execute on function public.supervise_message_image(uuid, text, text, text, text, integer) to authenticated;

drop policy if exists "supervisors upload chat images" on storage.objects;

create policy "supervisors upload chat images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'chat-images'
    and exists (select 1 from public.supervisor_profiles s where s.id = auth.uid())
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversation_supervise_gate'
  ) then
    alter publication supabase_realtime add table public.conversation_supervise_gate;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_agent_text'
  ) then
    alter publication supabase_realtime add table public.message_agent_text;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_customer_image'
  ) then
    alter publication supabase_realtime add table public.message_customer_image;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_agent_image'
  ) then
    alter publication supabase_realtime add table public.message_agent_image;
  end if;
end $$;