-- 012_admin_stats.sql
-- 执行顺序：第 12 个。先执行 001 到 011。
-- 可以重复执行。
--
-- 总控账号 admin。接入和转接各记一次接待，用来统计。

create table if not exists public.agent_receptions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  started_at timestamptz not null default now()
);

create index if not exists agent_receptions_agent_started_idx
  on public.agent_receptions (agent_id, started_at desc);

alter table public.agent_receptions enable row level security;

drop policy if exists "supervisor reads agent receptions" on public.agent_receptions;

create policy "supervisor reads agent receptions"
  on public.agent_receptions
  for select
  to authenticated
  using (exists (
    select 1 from public.supervisor_profiles
    where supervisor_profiles.id = auth.uid()
  ));

grant select on public.agent_receptions to authenticated;
revoke insert, update, delete on public.agent_receptions from anon, authenticated;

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

  if new.email ilike 'admin@staff.local' or new.email ilike 'supervisor@staff.local' then
    insert into public.supervisor_profiles (id, account)
    values (
      new.id,
      case
        when new.email ilike 'admin@staff.local' then 'admin'
        else 'supervisor'
      end
    )
    on conflict (id) do nothing;
    return new;
  end if;

  insert into public.agent_profiles (id, account, display_name)
  values (
    new.id,
    case
      when new.email ilike '%@staff.local' then split_part(new.email, '@', 1)
      else new.email
    end,
    case
      when new.email ilike '%@staff.local' then split_part(new.email, '@', 1)
      else left(new.email, 20)
    end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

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

create or replace function public.transfer_conversation(p_id uuid, p_agent_id uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.conversations;
  agent_label text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'NO_PROFILE';
  end if;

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

create or replace function public.create_agent(p_account text, p_password text, p_name text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  new_id uuid := gen_random_uuid();
  clean_account text := lower(btrim(p_account));
  clean_name text := btrim(p_name);
  staff_email text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if clean_account !~ '^[a-z0-9]{4,20}$' or clean_account in ('supervisor', 'admin') then
    raise exception 'INVALID_ACCOUNT';
  end if;

  if char_length(p_password) < 6 or char_length(p_password) > 72 then
    raise exception 'INVALID_PASSWORD';
  end if;

  if char_length(clean_name) < 1 or char_length(clean_name) > 20 then
    raise exception 'INVALID_DISPLAY_NAME';
  end if;

  staff_email := clean_account || '@staff.local';

  if exists (select 1 from auth.users where email = staff_email) then
    raise exception 'ACCOUNT_TAKEN';
  end if;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_id,
    'authenticated',
    'authenticated',
    staff_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

  insert into auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    new_id,
    jsonb_build_object('sub', new_id::text, 'email', staff_email),
    'email',
    new_id::text,
    now(),
    now(),
    now()
  );

  update public.agent_profiles
  set display_name = clean_name, updated_at = now()
  where id = new_id;
end;
$$;

create or replace function public.agent_stats()
returns table (
  agent_id uuid,
  active_count integer,
  total_receptions integer,
  today_receptions integer,
  sent_messages integer
)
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

  return query
  select
    profile.id,
    coalesce(active.total, 0)::integer,
    coalesce(reception.total, 0)::integer,
    coalesce(reception.today_total, 0)::integer,
    coalesce(sent.total, 0)::integer
  from public.agent_profiles as profile
  left join (
    select conversation.agent_id, count(*)::integer as total
    from public.conversations as conversation
    where conversation.status = 'active'
      and conversation.agent_id is not null
    group by conversation.agent_id
  ) as active on active.agent_id = profile.id
  left join (
    select
      reception_row.agent_id,
      count(*)::integer as total,
      count(*) filter (
        where (reception_row.started_at at time zone 'Asia/Shanghai')::date
          = (now() at time zone 'Asia/Shanghai')::date
      )::integer as today_total
    from public.agent_receptions as reception_row
    group by reception_row.agent_id
  ) as reception on reception.agent_id = profile.id
  left join (
    select message.sender_id, count(*)::integer as total
    from public.messages as message
    where message.sender_role = 'agent'
    group by message.sender_id
  ) as sent on sent.sender_id = profile.id
  order by profile.account;
end;
$$;

revoke all on function public.agent_stats() from public;
grant execute on function public.agent_stats() to authenticated;

select public.seed_staff_account('admin', '123456');

insert into public.supervisor_profiles (id, account)
select id, 'admin'
from auth.users
where email = 'admin@staff.local'
on conflict (id) do nothing;

delete from public.agent_profiles
where id in (
  select id from auth.users where email = 'admin@staff.local'
);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'agent_receptions'
  ) then
    alter publication supabase_realtime add table public.agent_receptions;
  end if;
end;
$$;
