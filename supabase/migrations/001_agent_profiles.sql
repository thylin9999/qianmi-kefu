-- 001_agent_profiles.sql
-- 执行顺序：第 1 个迁移。在 Supabase → SQL Editor 里整段执行。
-- 可以重复执行。
--
-- 客服登录账号创建在 Authentication → Users，不写在这个文件里。
-- 简单账号 AA1111 对应邮箱 aa1111@staff.local。

create table if not exists public.agent_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  account text not null unique,
  created_at timestamptz not null default now()
);

alter table public.agent_profiles enable row level security;

drop policy if exists "agent reads own profile" on public.agent_profiles;

create policy "agent reads own profile"
  on public.agent_profiles
  for select
  to authenticated
  using (id = auth.uid());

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

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_agent();

insert into public.agent_profiles (id, account)
select
  id,
  case
    when email ilike '%@staff.local' then split_part(email, '@', 1)
    else email
  end
from auth.users
where email is not null
on conflict (id) do nothing;
