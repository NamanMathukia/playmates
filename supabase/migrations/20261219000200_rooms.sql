create function public.room_rate(p_actor uuid,p_operation text,p_limit int) returns boolean language plpgsql set search_path = '' as $$
declare used int;
begin
  insert into public.room_rate_limits as l values (p_actor,p_operation,clock_timestamp(),1)
  on conflict (user_id,operation) do update set
    hits=case when l.window_start < clock_timestamp()-interval '1 minute' then 1 else l.hits+1 end,
    window_start=case when l.window_start < clock_timestamp()-interval '1 minute' then clock_timestamp() else l.window_start end
  returning hits into used;
  return used <= p_limit;
end $$;

create function public.room_signal(p_room uuid,p_event text) returns void language plpgsql set search_path = '' as $$
begin
  update public.rooms set revision=revision+1 where id=p_room;
  perform realtime.send('{}'::jsonb,p_event,'room:'||p_room::text,true);
end $$;

create function public.room_create(p_actor uuid,p_game text,p_code text,p_name text,p_max int,p_config jsonb,p_request uuid,p_dev boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare g public.games; r public.rooms;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,0));
  select * into r from public.rooms where created_by=p_actor and request_id=p_request;
  if found then return jsonb_build_object('code','CREATED','roomCode',r.room_code); end if;
  if not public.room_rate(p_actor,'create',8) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into g from public.games where slug=p_game;
  if not found or not (g.availability='available' or (g.availability='development' and p_dev)) then
    return '{"code":"GAME_UNAVAILABLE"}';
  end if;
  if p_max not between g.min_players and g.max_players then return '{"code":"INVALID_INPUT"}'; end if;
  if exists(select 1 from public.rooms where host_id=p_actor and status <> 'closed' and expires_at>now() offset 9)
    then return '{"code":"ROOM_LIMIT"}'; end if;
  insert into public.rooms(room_code,game_id,host_id,room_name,max_players,configuration,request_id,created_by)
  values(p_code,g.id,p_actor,p_name,p_max,p_config,p_request,p_actor)
  on conflict(room_code) do nothing returning * into r;
  if not found then return '{"code":"CODE_COLLISION"}'; end if;
  insert into public.room_players(room_id,user_id,seat_number,role,is_ready) values(r.id,p_actor,1,'host',true);
  return jsonb_build_object('code','CREATED','roomCode',r.room_code);
end $$;

create function public.room_admit(p_actor uuid,p_code text,p_dev boolean,p_admit boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; g public.games; member text; occupied int; seat int;
begin
  if not public.room_rate(p_actor,'invite',20) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found then return '{"code":"ROOM_NOT_FOUND"}'; end if;
  select membership_status into member from public.room_players where room_id=r.id and user_id=p_actor;
  if r.expires_at <= now() then return '{"code":"ROOM_EXPIRED"}'; end if;
  if r.status='closed' then return '{"code":"ROOM_CLOSED"}'; end if;
  select * into g from public.games where id=r.game_id;
  if not (g.availability='available' or (g.availability='development' and p_dev)) then return '{"code":"GAME_UNAVAILABLE"}'; end if;
  if member='active' then return jsonb_build_object('code','ALREADY_MEMBER','status',r.status); end if;
  if member='removed' then return '{"code":"PLAYER_REMOVED"}'; end if;
  if r.status='playing' then return '{"code":"GAME_STARTED"}'; end if;
  select count(*) into occupied from public.room_players where room_id=r.id and membership_status='active';
  if occupied >= r.max_players then
    return jsonb_build_object('code','ROOM_FULL','game',g.name,'slug',g.slug,'count',occupied,'capacity',r.max_players);
  end if;
  if not p_admit then return '{"code":"SEAT_AVAILABLE"}'; end if;
  select s into seat from generate_series(1,r.max_players) s
    where not exists(select 1 from public.room_players p where p.room_id=r.id and p.seat_number=s and p.membership_status='active') order by s limit 1;
  insert into public.room_players(room_id,user_id,seat_number) values(r.id,p_actor,seat)
  on conflict(room_id,user_id) do update set seat_number=excluded.seat_number,role='player',
    membership_status='active',is_ready=false,joined_at=now(),left_at=null,last_seen_at=now();
  perform public.room_signal(r.id,'player_joined');
  return '{"code":"JOINED","status":"lobby"}';
end $$;

create function public.room_change(p_actor uuid,p_code text,p_op text,p_target uuid default null,p_ready boolean default null,p_dev boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; m public.room_players; next_host uuid; event text;
begin
  if p_op <> 'heartbeat' and not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found then return '{"code":"ROOM_NOT_FOUND"}'; end if;
  if r.expires_at <= now() then return '{"code":"ROOM_EXPIRED"}'; end if;
  if r.status='closed' then return '{"code":"ROOM_CLOSED"}'; end if;
  select * into m from public.room_players where room_id=r.id and user_id=p_actor;
  if m.membership_status='removed' then return '{"code":"PLAYER_REMOVED"}'; end if;
  if not found or m.membership_status <> 'active' then return '{"code":"ACCESS_DENIED"}'; end if;
  if p_op <> 'leave' and not exists(select 1 from public.games where id=r.game_id and
    (availability='available' or (availability='development' and p_dev))) then return '{"code":"GAME_UNAVAILABLE"}'; end if;

  case p_op
    when 'ready' then
      if r.status <> 'lobby' then return '{"code":"GAME_STARTED"}'; end if;
      if m.is_ready is distinct from p_ready then
        update public.room_players set is_ready=p_ready where id=m.id;
        event := case when p_ready then 'player_ready' else 'player_unready' end;
      end if;
    when 'remove' then
      if r.host_id is distinct from p_actor or p_target=p_actor then return '{"code":"ACCESS_DENIED"}'; end if;
      if r.status <> 'lobby' then return '{"code":"GAME_STARTED"}'; end if;
      update public.room_players set membership_status='removed',left_at=now()
      where room_id=r.id and user_id=p_target and membership_status='active';
      if found then event := 'player_removed'; end if;
    when 'leave' then
      update public.room_players set membership_status='left',left_at=now() where id=m.id;
      event := 'player_left';
      if r.host_id=p_actor then
        select user_id into next_host from public.room_players where room_id=r.id and membership_status='active'
          order by joined_at,seat_number limit 1;
        if next_host is null then
          update public.rooms set host_id=null,status='closed' where id=r.id;
          update public.game_sessions set status='ended',ended_at=now() where room_id=r.id and status='active';
          event := 'room_closed';
        end if;
      end if;
    when 'heartbeat' then
      if m.last_seen_at < now()-interval '10 seconds' then
        update public.room_players set last_seen_at=now() where id=m.id;
        if m.last_seen_at < now()-interval '70 seconds' then event := 'player_reconnected'; end if;
      end if;
      if not exists(select 1 from public.room_players h where h.room_id=r.id and h.user_id=r.host_id
        and h.membership_status='active' and h.last_seen_at >= now()-make_interval(secs => coalesce(nullif(current_setting('playmates.host_grace_seconds',true),'')::int,120))) then
        select user_id into next_host from public.room_players where room_id=r.id and membership_status='active'
          and last_seen_at>=now()-interval '70 seconds' order by joined_at,seat_number limit 1;
      end if;
    else return '{"code":"INVALID_INPUT"}';
  end case;
  if next_host is not null and next_host is distinct from r.host_id then
    update public.room_players set role='player' where room_id=r.id and user_id=r.host_id;
    update public.room_players set role='host' where room_id=r.id and user_id=next_host;
    update public.rooms set host_id=next_host where id=r.id;
    perform public.room_signal(r.id,'host_changed');
  end if;
  if event is not null then perform public.room_signal(r.id,event); end if;
  return '{"code":"OK"}';
end $$;

create function public.room_snapshot(p_actor uuid,p_code text,p_dev boolean) returns jsonb language sql stable set search_path = '' as $$
  select coalesce((
    select case
      when p.membership_status='removed' then '{"code":"PLAYER_REMOVED"}'::jsonb
      when p.membership_status is distinct from 'active' then '{"code":"ACCESS_DENIED"}'::jsonb
      when r.expires_at<=now() then '{"code":"ROOM_EXPIRED"}'::jsonb
      when r.status='closed' then '{"code":"ROOM_CLOSED"}'::jsonb
      when not (g.availability='available' or (g.availability='development' and p_dev)) then '{"code":"GAME_UNAVAILABLE"}'::jsonb
      else jsonb_build_object(
        'code','OK','id',r.id,'roomCode',r.room_code,'name',r.room_name,'gameSlug',g.slug,
        'status',r.status,'hostId',r.host_id,'capacity',r.max_players,'minimum',g.min_players,
        'revision',r.revision,'me',p_actor,'configuration',r.configuration,'expiresAt',r.expires_at,
        'players',(select jsonb_agg(jsonb_build_object('id',m.user_id,'name',pr.display_name,'avatar',pr.avatar_url,
          'seat',m.seat_number,'ready',m.is_ready,'lastSeen',m.last_seen_at) order by m.seat_number)
          from public.room_players m join public.profiles pr on pr.id=m.user_id where m.room_id=r.id and m.membership_status='active'),
        'session',(select jsonb_build_object('id',s.id,'version',s.state_version,'publicState',pub.state,'privateState',priv.state)
          from public.game_sessions s join public.game_public_states pub on pub.session_id=s.id
          left join public.game_private_states priv on priv.session_id=s.id and priv.user_id=p_actor
          where s.room_id=r.id and s.status='active'))
    end
    from public.rooms r join public.games g on g.id=r.game_id
    left join public.room_players p on p.room_id=r.id and p.user_id=p_actor where r.room_code=p_code
  ),'{"code":"ACCESS_DENIED"}');
$$;

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
    ('room_rate','room_signal','room_create','room_admit','room_change','room_snapshot') loop
    execute format('revoke all on function %s from public, anon, authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
end $$;
