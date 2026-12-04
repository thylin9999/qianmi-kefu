-- 020_control_reception_analytics.sql
-- 总控接待统计图表：按时间桶与客服聚合 agent_receptions。

create index if not exists agent_receptions_started_at_idx
  on public.agent_receptions (started_at desc);

create or replace function public.control_reception_analytics(
  p_agent_id uuid default null,
  p_range text default '7d'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_range text := coalesce(nullif(trim(p_range), ''), '7d');
  v_start timestamptz;
  v_unit text;
  v_step interval;
  v_trunc text;
  v_total int;
  v_team_total int;
begin
  if auth.uid() is null or not exists (
    select 1 from public.supervisor_profiles where id = auth.uid()
  ) then
    raise exception 'SESSION';
  end if;

  v_start := case v_range
    when '1d' then now() - interval '1 day'
    when '7d' then now() - interval '7 days'
    when '15d' then now() - interval '15 days'
    when '30d' then now() - interval '30 days'
    when '90d' then now() - interval '90 days'
    when '180d' then now() - interval '180 days'
    else now() - interval '7 days'
  end;

  v_unit := case
    when v_range = '1d' then 'hour'
    when v_range in ('7d', '15d', '30d') then 'day'
    else 'week'
  end;

  v_trunc := v_unit;
  v_step := case v_unit
    when 'hour' then interval '1 hour'
    when 'day' then interval '1 day'
    else interval '1 week'
  end;

  select count(*)::int
  into v_total
  from public.agent_receptions as r
  where r.started_at >= v_start
    and (p_agent_id is null or r.agent_id = p_agent_id);

  select count(*)::int
  into v_team_total
  from public.agent_receptions as r
  where r.started_at >= v_start;

  return jsonb_build_object(
    'range', v_range,
    'bucket_unit', v_unit,
    'from', v_start,
    'to', now(),
    'total', v_total,
    'team_total', v_team_total,
    'agent_id', p_agent_id,
    'series',
      coalesce((
        with filtered as (
          select r.started_at
          from public.agent_receptions as r
          where r.started_at >= v_start
            and (p_agent_id is null or r.agent_id = p_agent_id)
        ),
        bounds as (
          select
            date_trunc(v_trunc, v_start) as start_bucket,
            date_trunc(v_trunc, now()) as end_bucket
        ),
        slots as (
          select generate_series(
            (select start_bucket from bounds),
            (select end_bucket from bounds),
            v_step
          ) as bucket
        ),
        counts as (
          select date_trunc(v_trunc, started_at) as bucket, count(*)::int as count
          from filtered
          group by 1
        )
        select jsonb_agg(
          jsonb_build_object(
            't', s.bucket,
            'count', coalesce(c.count, 0)
          )
          order by s.bucket
        )
        from slots as s
        left join counts as c on c.bucket = s.bucket
      ), '[]'::jsonb),
    'agents',
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'agent_id', p.id,
            'account', p.account,
            'display_name', p.display_name,
            'count', agg.count
          )
          order by agg.count desc
        )
        from (
          select r.agent_id, count(*)::int as count
          from public.agent_receptions as r
          where r.started_at >= v_start
            and (p_agent_id is null or r.agent_id = p_agent_id)
          group by r.agent_id
        ) as agg
        join public.agent_profiles as p on p.id = agg.agent_id
      ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.control_reception_analytics(uuid, text) from public;
grant execute on function public.control_reception_analytics(uuid, text) to authenticated;