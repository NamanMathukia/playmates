insert into public.games (slug,name,description,category,artwork_key,min_players,max_players,availability,configuration_schema)
values ('rummy','Rummy','Draw, group, and declare in 13-card Indian Points Rummy. The lowest match score wins.','cards','rummy',2,6,'available','{"rounds":{"enum":[0,1,3,5,10]},"seconds":{"enum":[30,60]}}')
on conflict(slug) do update set availability=excluded.availability,description=excluded.description,
  min_players=excluded.min_players,max_players=excluded.max_players,configuration_schema=excluded.configuration_schema;

-- Extend the existing versioned bot actions and seat invitations to Rummy.
create or replace function public.bluff_transfer_controller(p_session uuid,p_seat int,p_old uuid,p_new uuid,p_human boolean)
returns void language plpgsql set search_path='' as $$
declare v int; authoritative jsonb; private_view jsonb;
begin
  update public.game_sessions set state_version=state_version+1 where id=p_session returning state_version into v;
  update public.game_server_states set
    state=jsonb_set(
      jsonb_set(jsonb_set(state,array['controllers',p_seat::text],to_jsonb(p_new)),
        array['credit',p_seat::text],'null'::jsonb),
      '{votes}',(state->'votes')-p_old::text),
    version=v where session_id=p_session returning state into authoritative;
  if authoritative ? 'payments' then
    update public.game_server_states set state=jsonb_set(state,array['payments',p_seat::text],'null'::jsonb)
      where session_id=p_session;
  end if;
  update public.game_public_states set
    state=jsonb_set(jsonb_set(state,'{votes}',(state->'votes')-p_old::text),
      '{active}',case when state->>'active'=p_old::text then to_jsonb(p_new) else state->'active' end),
    version=v where session_id=p_session;
  delete from public.game_private_states where session_id=p_session and user_id=p_old;
  update public.game_private_states set version=v where session_id=p_session;
  if p_human then
    if authoritative ? 'payments' then
      private_view := jsonb_build_object('id',p_new,'seat',p_seat,
        'hiddenCount',jsonb_array_length(authoritative->'hidden'->p_seat),
        'playedCount',jsonb_array_length(authoritative->'played'->p_seat),'payment',null);
    elsif authoritative ? 'wild' then
      private_view:=jsonb_build_object('id',p_new,'seat',p_seat,'hand',authoritative->'hands'->p_seat,
        'protectedId',case when (authoritative->>'activeSeat')::int=p_seat then authoritative->'protectedId' else 'null'::jsonb end,
        'invalid',null);
    else
      private_view := jsonb_build_object('id',p_new,'seat',p_seat,'hand',
        case when (authoritative->'ranking') @> jsonb_build_array(p_seat)
          then '[]'::jsonb else authoritative->'hands'->p_seat end,
        'challengeTokens',case when authoritative->>'phase'='challenge_select'
          and (authoritative->'challenge'->>'challenger')::int=p_seat
          then (select coalesce(jsonb_agg(option->'token' order by ordinality),'[]'::jsonb)
            from jsonb_array_elements(authoritative->'challenge'->'options') with ordinality item(option,ordinality))
          else '[]'::jsonb end);
    end if;
    insert into public.game_private_states(session_id,user_id,state,version)
      values(p_session,p_new,private_view,v);
  end if;
end $$;

create or replace function public.room_bluff_authorize(p_actor uuid,p_code text,p_target uuid,p_username text)
returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; s uuid; occupant public.room_players; replacement uuid;
begin
  if not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.host_id is distinct from p_actor or r.status<>'playing' or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug in ('bluff','mangoose','rummy'))
    then return '{"code":"ACCESS_DENIED"}'; end if;
  select id into s from public.game_sessions where room_id=r.id and status='active'
    and not exists(select 1 from public.game_results where session_id=game_sessions.id);
  if not found then return '{"code":"GAME_COMPLETE"}'; end if;
  select * into occupant from public.room_players where room_id=r.id and coalesce(user_id,id)=p_target and membership_status='active';
  if not found or occupant.user_id=p_actor or (occupant.user_id is not null and occupant.last_seen_at>now()-interval '30 seconds')
    then return '{"code":"CONFLICT"}'; end if;
  select id into replacement from public.profiles where lower(username)=lower(p_username);
  if replacement is null or exists(select 1 from public.room_players where room_id=r.id and user_id=replacement and membership_status in ('active','removed'))
    then return '{"code":"INVALID_INPUT"}'; end if;

  delete from public.bluff_seat_invites where room_id=r.id and (seat_id=occupant.id or player_id=replacement);
  insert into public.bluff_seat_invites(room_id,session_id,player_id,seat_id)
    values(r.id,s,replacement,occupant.id);
  return '{"code":"OK"}';
end $$;

-- Only the authenticated username authorized for this exact seat can use the normal room link.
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
  if r.status='playing' and g.slug in ('bluff','mangoose','rummy') then return public.room_bluff_claim(r.id,p_actor,p_admit); end if;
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
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot','bluff','mangoose','rummy'))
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
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot','bluff','mangoose','rummy'))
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
  elsif phase in ('draw','discard') then
    if active is distinct from p_bot::text
      or not exists(select 1 from public.games where id=r.game_id and slug='rummy')
      or (phase='draw' and p_action_type<>'draw')
      or (phase='discard' and p_action_type not in ('discard','declare'))
      then return '{"code":"INVALID_ACTION"}'; end if;
  elsif phase='challenge_select' then
    if active is distinct from p_bot::text or p_action_type<>'select_challenge_card'
      or not exists(select 1 from public.games where id=r.game_id and slug='bluff')
      then return '{"code":"INVALID_ACTION"}'; end if;
  elsif p_action_type='call_mangoose' then
    if phase<>'play' or seat.user_id is not null or not exists (
      select 1 from public.games g join public.game_public_states p on p.session_id=s.id
      where g.id=r.game_id and g.slug='mangoose'
        and p.state->'window'->'id'=p_action->'window'
        and (p.state->'window'->>'seat')::int<>seat.seat_number-1
    ) then return '{"code":"INVALID_ACTION"}'; end if;
  elsif phase not in ('trump','fetch','return','play') or active is distinct from p_bot::text
    then return '{"code":"INVALID_ACTION"}'; end if;
  return public.game_commit(p_requester,p_code,'action',p_revision,p_session,p_version,p_action_id,
    p_action_type,p_action||jsonb_build_object('botActor',p_bot),p_state,p_public,p_private,p_result,false);
end $$;
create or replace function public.room_change(p_actor uuid,p_code text,p_op text,p_target uuid default null,p_ready boolean default null,p_dev boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; m public.room_players; next_host uuid; event text; transfer_session uuid; backup_bot uuid;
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
      if r.status='playing' and exists(select 1 from public.games where id=r.game_id and slug in ('bluff','mangoose','rummy'))
        and exists(select 1 from public.room_players where room_id=r.id and membership_status='active' and user_id is not null) then
        select id into transfer_session from public.game_sessions where room_id=r.id and status='active'
          and not exists(select 1 from public.game_results where session_id=game_sessions.id);
        if found then
          insert into public.room_players(room_id,seat_number,is_ready,bot_difficulty)
            values(r.id,m.seat_number,true,'medium') returning id into backup_bot;
          update public.bluff_seat_invites set seat_id=backup_bot where room_id=r.id and seat_id=m.id;
          perform public.bluff_transfer_controller(transfer_session,m.seat_number-1,p_actor,backup_bot,false);
        end if;
      end if;
      if r.host_id=p_actor then
        select user_id into next_host from public.room_players where room_id=r.id and membership_status='active' and user_id is not null
          order by joined_at,seat_number limit 1;
        if next_host is null then
          update public.rooms set host_id=null,status='closed' where id=r.id;
          update public.game_sessions set status='ended',ended_at=now() where room_id=r.id and status='active';
          event := 'room_closed';
        end if;
      end if;
    when 'heartbeat' then
      if m.last_seen_at < now()-interval '5 seconds' then
        update public.room_players set last_seen_at=now() where id=m.id;
        if m.last_seen_at < now()-interval '70 seconds' then event := 'player_reconnected'; end if;
      end if;
      if not exists(select 1 from public.room_players h where h.room_id=r.id and h.user_id=r.host_id
        and h.membership_status='active' and h.last_seen_at >= now()-make_interval(secs => coalesce(nullif(current_setting('playmates.host_grace_seconds',true),'')::int,120))) then
        select user_id into next_host from public.room_players where room_id=r.id and membership_status='active' and user_id is not null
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

-- Only completed matches credited to this identity contribute to the personal statistics.
create function public.rummy_profile_summary(p_actor uuid) returns jsonb
language sql stable set search_path='' as $$
  with entries as (
    select r.result->'stats'->((seat.ordinality-1)::int) as stats,
      (r.result->'totals'->>((seat.ordinality-1)::int))::int as score,
      r.result->'winners' ? p_actor::text as won
    from public.game_results r join public.game_sessions s on s.id=r.session_id
    join public.games g on g.id=s.game_id
    cross join lateral jsonb_array_elements_text(r.result->'credit') with ordinality as seat(player,ordinality)
    where g.slug='rummy' and r.result->>'status'='complete' and seat.player=p_actor::text
  )
  select jsonb_build_object('matches',count(*),'wins',count(*) filter(where won),
    'rounds',coalesce(sum((stats->>'rounds')::int),0),'roundWins',coalesce(sum((stats->>'roundWins')::int),0),
    'penalty',coalesce(sum(score),0),'best',min(score),
    'valid',coalesce(sum((stats->>'valid')::int),0),'invalid',coalesce(sum((stats->>'invalid')::int),0),
    'first',coalesce(sum((stats->>'first')::int),0),'middle',coalesce(sum((stats->>'middle')::int),0))
  from entries;
$$;
revoke all on function public.rummy_profile_summary(uuid) from public,anon,authenticated;
grant execute on function public.rummy_profile_summary(uuid) to service_role;
