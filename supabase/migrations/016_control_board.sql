-- 016_control_board.sql
-- 执行顺序：第 16 个。先执行 001 到 015。
-- 可以重复执行。
--
-- 总控给客服一个内部姓名，客户仍只看到对外昵称。
-- 客户页标题和欢迎语可以另填繁体、英语，留空则用简体。
-- 没人在线时给客户一句，给客服的公告有内容才显示。

alter table public.agent_profiles
  add column if not exists internal_name text;

alter table public.agent_profiles
  drop constraint if exists agent_profiles_internal_name_length;

alter table public.agent_profiles
  add constraint agent_profiles_internal_name_length
  check (internal_name is null or char_length(internal_name) between 1 and 20);

alter table public.site_settings
  add column if not exists page_title_hant text not null default '',
  add column if not exists page_title_en text not null default '',
  add column if not exists welcome_text_hant text not null default '',
  add column if not exists welcome_text_en text not null default '',
  add column if not exists offline_text text not null default '',
  add column if not exists notice_text text not null default '';

alter table public.site_settings
  drop constraint if exists site_settings_title_hant_length,
  drop constraint if exists site_settings_title_en_length,
  drop constraint if exists site_settings_welcome_hant_length,
  drop constraint if exists site_settings_welcome_en_length,
  drop constraint if exists site_settings_offline_length,
  drop constraint if exists site_settings_notice_length;

alter table public.site_settings
  add constraint site_settings_title_hant_length check (char_length(page_title_hant) <= 40),
  add constraint site_settings_title_en_length check (char_length(page_title_en) <= 40),
  add constraint site_settings_welcome_hant_length check (char_length(welcome_text_hant) <= 200),
  add constraint site_settings_welcome_en_length check (char_length(welcome_text_en) <= 200),
  add constraint site_settings_offline_length check (char_length(offline_text) <= 200),
  add constraint site_settings_notice_length check (char_length(notice_text) <= 200);

create or replace function public.set_agent_internal_name(p_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if not exists (select 1 from public.agent_profiles where id = p_id) then
    raise exception 'NOT_FOUND';
  end if;

  if clean_name is not null and (char_length(clean_name) < 1 or char_length(clean_name) > 20) then
    raise exception 'INVALID_INTERNAL';
  end if;

  update public.agent_profiles
  set internal_name = clean_name,
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.force_agent_offline(p_id uuid)
returns void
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

  if not exists (select 1 from public.agent_profiles where id = p_id) then
    raise exception 'NOT_FOUND';
  end if;

  update public.agent_profiles
  set is_online = false,
      updated_at = now()
  where id = p_id;
end;
$$;

drop function if exists public.save_site_settings(text, text);

create or replace function public.save_site_settings(
  p_title text,
  p_welcome text,
  p_title_hant text,
  p_welcome_hant text,
  p_title_en text,
  p_welcome_en text,
  p_offline text,
  p_notice text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_title text := btrim(coalesce(p_title, ''));
  clean_welcome text := btrim(coalesce(p_welcome, ''));
  clean_title_hant text := btrim(coalesce(p_title_hant, ''));
  clean_welcome_hant text := btrim(coalesce(p_welcome_hant, ''));
  clean_title_en text := btrim(coalesce(p_title_en, ''));
  clean_welcome_en text := btrim(coalesce(p_welcome_en, ''));
  clean_offline text := btrim(coalesce(p_offline, ''));
  clean_notice text := btrim(coalesce(p_notice, ''));
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'NOT_SUPERVISOR';
  end if;

  if char_length(clean_title) < 1 or char_length(clean_title) > 40
    or char_length(clean_title_hant) > 40
    or char_length(clean_title_en) > 40 then
    raise exception 'INVALID_TITLE';
  end if;

  if char_length(clean_welcome) > 200
    or char_length(clean_welcome_hant) > 200
    or char_length(clean_welcome_en) > 200 then
    raise exception 'INVALID_WELCOME';
  end if;

  if char_length(clean_offline) > 200 then
    raise exception 'INVALID_OFFLINE';
  end if;

  if char_length(clean_notice) > 200 then
    raise exception 'INVALID_NOTICE';
  end if;

  insert into public.site_settings (
    id,
    page_title,
    welcome_text,
    page_title_hant,
    welcome_text_hant,
    page_title_en,
    welcome_text_en,
    offline_text,
    notice_text,
    updated_at
  )
  values (
    1,
    clean_title,
    clean_welcome,
    clean_title_hant,
    clean_welcome_hant,
    clean_title_en,
    clean_welcome_en,
    clean_offline,
    clean_notice,
    now()
  )
  on conflict (id) do update
  set page_title = excluded.page_title,
      welcome_text = excluded.welcome_text,
      page_title_hant = excluded.page_title_hant,
      welcome_text_hant = excluded.welcome_text_hant,
      page_title_en = excluded.page_title_en,
      welcome_text_en = excluded.welcome_text_en,
      offline_text = excluded.offline_text,
      notice_text = excluded.notice_text,
      updated_at = now();
end;
$$;

revoke all on function public.set_agent_internal_name(uuid, text) from public;
revoke all on function public.force_agent_offline(uuid) from public;
revoke all on function public.save_site_settings(text, text, text, text, text, text, text, text) from public;

grant execute on function public.set_agent_internal_name(uuid, text) to authenticated;
grant execute on function public.force_agent_offline(uuid) to authenticated;
grant execute on function public.save_site_settings(text, text, text, text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
