-- 019_agent_desk_settings.sql
-- 客服接待偏好（音量、通知、列表等），按账号保存在 agent_profiles.desk_settings。

alter table public.agent_profiles
  add column if not exists desk_settings jsonb not null default '{}'::jsonb;

create or replace function public.my_desk_settings()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select desk_settings from public.agent_profiles where id = auth.uid() and not disabled),
    '{}'::jsonb
  );
$$;

create or replace function public.save_my_desk_settings(p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merged jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.agent_profiles where id = auth.uid() and not disabled
  ) then
    raise exception 'SESSION';
  end if;

  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'INVALID_SETTINGS';
  end if;

  update public.agent_profiles
  set desk_settings = coalesce(desk_settings, '{}'::jsonb) || p_settings
  where id = auth.uid()
  returning desk_settings into v_merged;

  return v_merged;
end;
$$;

revoke all on function public.my_desk_settings() from public;
revoke all on function public.save_my_desk_settings(jsonb) from public;
grant execute on function public.my_desk_settings() to authenticated;
grant execute on function public.save_my_desk_settings(jsonb) to authenticated;