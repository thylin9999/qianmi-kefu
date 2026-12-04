-- 024_supervisor_profiles_policy_fix.sql
-- 修复 supervisor_profiles 列表策略的无限递归。

create or replace function public.is_supervisor(p_uid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.supervisor_profiles
    where id = p_uid
  );
$$;

revoke all on function public.is_supervisor(uuid) from public;
grant execute on function public.is_supervisor(uuid) to authenticated;

drop policy if exists "supervisor reads own profile" on public.supervisor_profiles;
drop policy if exists "supervisors read supervisor directory" on public.supervisor_profiles;

create policy "supervisors read supervisor profiles"
  on public.supervisor_profiles
  for select
  to authenticated
  using (public.is_supervisor(auth.uid()));