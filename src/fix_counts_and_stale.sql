-- PITX Bus Tracker: stop stale passengers and stale buses from showing as live.
-- Run in Supabase > SQL Editor. Part 1 is the important one. Part 2 is optional.

-- ============ PART 1: waiting / sharing counts ============
-- Before: every row in passenger_sessions marked WAITING_TO_BOARD or SHARING_LOCATION was
-- counted forever, and every "pick" created a new row, so closed tabs and repeat taps piled up.
-- Now: one row per device (its newest session), waiting counts only if active in the last
-- 45 minutes, sharing counts only if a location report arrived in the last 2 minutes.
create or replace view public.route_passenger_counts as
with latest as (
  select distinct on (s.device_id)
         s.id, s.route_id, s.status, s.last_active_at,
         exists (select 1 from public.location_reports lr
                  where lr.session_id = s.id
                    and lr.captured_at > now() - interval '2 minutes') as reporting
    from public.passenger_sessions s
   order by s.device_id, s.last_active_at desc nulls last
)
select r.code as route_code,
       (count(l.id) filter (where l.status = 'WAITING_TO_BOARD'
                              and l.last_active_at > now() - interval '45 minutes'))::integer as waiting,
       (count(l.id) filter (where l.status = 'SHARING_LOCATION' and l.reporting))::integer as sharing
  from public.routes r
  left join latest l on l.route_id = r.id
 group by r.code;


-- ============ PART 2 (optional): hide a bus position that has gone quiet ============
-- A bus with no new estimate for 5 minutes shows "No estimate yet" instead of an old position.
-- Change '5 minutes' to taste. Skip this part if you want old positions to stay on the map.
create or replace view public.live_buses as
select t.id as trip_id,
       t.bus_label,
       r.code as route_code,
       case when be.updated_at > now() - interval '5 minutes' then st_y(be.estimated_position) end as latitude,
       case when be.updated_at > now() - interval '5 minutes' then st_x(be.estimated_position) end as longitude,
       case when be.updated_at > now() - interval '5 minutes' then be.progress_fraction end as progress_fraction,
       be.confidence_level,
       be.confidence_score,
       coalesce(be.report_count, 0) as report_count,
       be.updated_at
  from trips t
  join routes r on r.id = t.route_id
  left join bus_estimates be on be.trip_id = t.id;


-- ============ PART 3: run this and send me the result ============
-- It shows what recalculates bus_estimates when a report arrives.
select tgname, pg_get_triggerdef(oid) as definition
  from pg_trigger
 where tgrelid in ('public.location_reports'::regclass, 'public.passenger_sessions'::regclass)
   and not tgisinternal;
