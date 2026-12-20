insert into public.games (slug,name,description,category,artwork_key,min_players,max_players,availability,configuration_schema)
values ('mendikot','Mendikot','Play in two teams of two and capture the four tens. Choose Open Trump or discover trump during play.','cards','mendikot',4,4,'available','{"mode":{"enum":["open","cut"]}}')
on conflict(slug) do update set availability=excluded.availability, description=excluded.description,
  configuration_schema=excluded.configuration_schema;

create or replace function public.room_admit(p_actor uuid,p_code text,p_dev boolean,p_admit boolean)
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
  if r.status='playing' and not (g.slug='mendikot' and exists(
    select 1 from public.game_sessions s join public.game_public_states p on p.session_id=s.id
    where s.room_id=r.id and s.status='active' and p.state->>'phase'='vote'
  )) then return '{"code":"GAME_STARTED"}'; end if;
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
  return jsonb_build_object('code','JOINED','status',r.status);
end $$;

create or replace function public.room_manage_bot(p_actor uuid,p_code text,p_op text,p_difficulty text,p_target uuid)
returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; seat int;
begin
  if not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.host_id is distinct from p_actor or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot'))
    then return '{"code":"ACCESS_DENIED"}'; end if;
  if r.status<>'lobby' and not (
    p_op='add_bot' and exists(select 1 from public.game_sessions s
      join public.game_public_states p on p.session_id=s.id join public.games g on g.id=s.game_id
      where s.room_id=r.id and s.status='active' and g.slug='mendikot' and p.state->>'phase'='vote')
  ) then return '{"code":"GAME_STARTED"}'; end if;
  if p_op<>'remove_bot' and (p_difficulty is null or p_difficulty not in ('easy','medium','hard'))
    then return '{"code":"INVALID_INPUT"}'; end if;
  if p_op='add_bot' then
    select i into seat from generate_series(1,r.max_players) i where not exists
      (select 1 from public.room_players where room_id=r.id and seat_number=i and membership_status='active')
      order by i limit 1;
    if seat is null then return '{"code":"ROOM_FULL"}'; end if;
    insert into public.room_players(room_id,user_id,seat_number,role,is_ready,bot_difficulty)
      values(r.id,null,seat,'player',true,p_difficulty);
  elsif p_op='configure_bot' then
    update public.room_players set bot_difficulty=p_difficulty where room_id=r.id and id=p_target and user_id is null and membership_status='active';
    if not found then return '{"code":"INVALID_INPUT"}'; end if;
  elsif p_op='remove_bot' then
    delete from public.room_players where room_id=r.id and id=p_target and user_id is null and membership_status='active';
    if not found then return '{"code":"INVALID_INPUT"}'; end if;
  else return '{"code":"INVALID_INPUT"}';
  end if;
  perform public.room_signal(r.id,'room_updated');
  return '{"code":"OK"}';
end $$;

create or replace function public.game_commit_bot(
  p_requester uuid,p_bot uuid,p_code text,p_revision bigint,p_session uuid,p_version int,p_action_id uuid,
  p_action_type text,p_action jsonb,p_state jsonb,p_public jsonb,p_private jsonb,p_result jsonb,
  p_grace_ms int,p_delay_ms int
) returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; seat public.room_players; s public.game_sessions; phase text; active text;
begin
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.status<>'playing' or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot'))
    then return '{"code":"ACCESS_DENIED"}'; end if;
  if not exists(select 1 from public.room_players where room_id=r.id and user_id=p_requester
      and membership_status='active' and last_seen_at>now()-make_interval(secs=>p_grace_ms/1000.0))
    then return '{"code":"ACCESS_DENIED"}'; end if;
  select * into s from public.game_sessions where id=p_session and room_id=r.id and status='active';
  if not found or s.state_version<>p_version or r.revision<>p_revision then return '{"code":"CONFLICT"}'; end if;
  if s.updated_at>now()-make_interval(secs=>p_delay_ms/1000.0) then return '{"code":"OK"}'; end if;
  select * into seat from public.room_players where room_id=r.id and coalesce(user_id,id)=p_bot and membership_status='active';
  if not found or (seat.user_id is not null and seat.last_seen_at>now()-make_interval(secs=>p_grace_ms/1000.0))
    then return '{"code":"CONFLICT"}'; end if;
  select state->>'phase',state->>'active' into phase,active from public.game_public_states where session_id=s.id;
  if phase='vote' then
    if seat.user_id is not null or p_action_type<>'continue_round' then return '{"code":"INVALID_ACTION"}'; end if;
  elsif phase not in ('trump','fetch','return','play') or active is distinct from p_bot::text
    then return '{"code":"INVALID_ACTION"}'; end if;
  return public.game_commit(p_requester,p_code,'action',p_revision,p_session,p_version,p_action_id,
    p_action_type,p_action||jsonb_build_object('botActor',p_bot),p_state,p_public,p_private,p_result,false);
end $$;


create function public.room_mendikot_seat(p_actor uuid,p_code text,p_seat int)
returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms;
begin
  if not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.expires_at<=now() or r.status<>'lobby' or not exists (
    select 1 from public.games where id=r.game_id and slug='mendikot'
  ) then return '{"code":"ACCESS_DENIED"}'; end if;
  if p_seat is null or p_seat not between 1 and r.max_players then return '{"code":"INVALID_INPUT"}'; end if;
  if not exists(select 1 from public.room_players where room_id=r.id and user_id=p_actor and membership_status='active')
    then return '{"code":"ACCESS_DENIED"}'; end if;
  if exists(select 1 from public.room_players where room_id=r.id and seat_number=p_seat and membership_status='active' and user_id is distinct from p_actor)
    then return '{"code":"CONFLICT"}'; end if;
  update public.room_players set seat_number=p_seat
    where room_id=r.id and user_id=p_actor and membership_status='active' and seat_number<>p_seat;
  if found then perform public.room_signal(r.id,'room_updated'); end if;
  return '{"code":"OK"}';
end $$;
revoke all on function public.room_mendikot_seat(uuid,text,int) from public,anon,authenticated;
grant execute on function public.room_mendikot_seat(uuid,text,int) to service_role;

create function public.mendikot_departure() returns trigger language plpgsql set search_path='' as $$
declare session uuid; v int; projection jsonb; finished jsonb;
begin
  select s.id,s.state_version+1,p.state into session,v,projection
  from public.game_sessions s join public.games g on g.id=s.game_id
  join public.game_public_states p on p.session_id=s.id
  where s.room_id=new.room_id and s.status='active' and g.slug='mendikot'
  and not exists(select 1 from public.game_results r where r.session_id=s.id);
  if not found then return new; end if;
  if projection->>'phase'='vote' then
    update public.game_server_states set state=jsonb_set(state,'{votes}',(state->'votes')-old.user_id::text),version=v where session_id=session;
    update public.game_public_states set state=jsonb_set(state,'{votes}',(state->'votes')-old.user_id::text),version=v where session_id=session;
    delete from public.game_private_states where session_id=session and user_id=old.user_id;
    update public.game_private_states set version=v where session_id=session;
  else
    update public.game_server_states set state=jsonb_set(state,'{phase}','"abandoned"'),version=v where session_id=session;
    update public.game_public_states set state=jsonb_set(state,'{phase}','"abandoned"'),version=v where session_id=session;
    delete from public.game_private_states where session_id=session;
    finished := jsonb_build_object('status','abandoned','teams',projection->'teams','rounds',projection->'history');
    insert into public.game_results(session_id,result) values(session,finished);
  end if;
  update public.game_sessions set state_version=v where id=session;
  return new;
end $$;
revoke all on function public.mendikot_departure() from public,anon,authenticated;
grant execute on function public.mendikot_departure() to service_role;
create trigger mendikot_roster_departure after update of membership_status on public.room_players
for each row when (old.membership_status='active' and new.membership_status<>'active')
execute function public.mendikot_departure();
