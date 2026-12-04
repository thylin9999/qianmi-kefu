-- 022_supervise_auto_release_60s.sql
-- 监管延迟默认自动放行改为 60 秒。

alter table public.conversation_supervise_gate
  alter column auto_release_seconds set default 60;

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