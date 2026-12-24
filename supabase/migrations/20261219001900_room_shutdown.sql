-- Close rooms under their existing row lock when the last human leaves.
create or replace function public.room_change(p_actor uuid,p_code text,p_op text,p_target uuid default null,p_ready boolean default null,p_dev boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; m public.room_players; next_host uuid; event text; transfer_session uuid; backup_bot uuid;
begin
  if p_op not in ('heartbeat','leave','finish_leave') and not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found then return '{"code":"ROOM_NOT_FOUND"}'; end if;
  if r.expires_at <= now() then return '{"code":"ROOM_EXPIRED"}'; end if;
  if r.status='closed' then
    if p_op in ('leave','finish_leave') and exists(select 1 from public.room_players
      where room_id=r.id and user_id=p_actor and membership_status='left')
      then return '{"code":"OK"}'; end if;
    return '{"code":"ROOM_CLOSED"}';
  end if;
  select * into m from public.room_players where room_id=r.id and user_id=p_actor;
  if m.membership_status='removed' then return '{"code":"PLAYER_REMOVED"}'; end if;
  if (m.membership_status is distinct from 'active') and exists(
    select 1 from public.poker_spectators where room_id=r.id and player_id=p_actor)
    and p_op in ('heartbeat','leave') then
    if p_op='leave' then delete from public.poker_spectators where room_id=r.id and player_id=p_actor; end if;
    return '{"code":"OK"}';
  end if;
  if not found or m.membership_status <> 'active' then return '{"code":"ACCESS_DENIED"}'; end if;
  if p_op not in ('leave','finish_leave') and not exists(select 1 from public.games where id=r.game_id and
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
    when 'leave', 'finish_leave' then
      update public.room_players set membership_status='left',left_at=now() where id=m.id;
      event := 'player_left';
      if p_op='finish_leave' then
        delete from public.game_private_states where user_id=p_actor and session_id in
          (select id from public.game_sessions where room_id=r.id and status='active');
        delete from public.poker_spectators where room_id=r.id and player_id=p_actor;
      end if;
      if not exists(select 1 from public.room_players
          where room_id=r.id and membership_status='active' and user_id is not null) then
        update public.rooms set host_id=null,status='closed',reaction=null where id=r.id;
        update public.game_sessions set status='ended',ended_at=now()
          where room_id=r.id and status='active';
        update public.room_players set membership_status='left',left_at=now()
          where room_id=r.id and membership_status='active';
        delete from public.game_bot_leases where session_id in
          (select id from public.game_sessions where room_id=r.id);
        delete from public.bluff_seat_invites where room_id=r.id;
        delete from public.friend_game_invites where room_id=r.id;
        delete from public.poker_spectators where room_id=r.id;
        delete from public.room_chat_messages where room_id=r.id;
        perform public.room_signal(r.id,'room_closed');
        return '{"code":"OK"}';
      end if;
      if p_op='leave' and r.status='playing' and exists(select 1 from public.games where id=r.game_id and slug in ('bluff','mangoose','rummy','teen-patti'))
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
      if p_op='leave' and r.status='playing' and coalesce((r.configuration->>'bots')::boolean,true)
        and exists(select 1 from public.games where id=r.game_id and slug='poker')
        and exists(select 1 from public.room_players where room_id=r.id and membership_status='active' and user_id is not null)
      then
        insert into public.room_players(room_id,seat_number,is_ready,bot_difficulty,poker_inherits_stack)
          values(r.id,m.seat_number,true,'medium',true) returning id into backup_bot;
        update public.bluff_seat_invites set seat_id=backup_bot where room_id=r.id and seat_id=m.id;
      end if;
      if r.host_id=p_actor then
        select user_id into next_host from public.room_players where room_id=r.id and membership_status='active' and user_id is not null
          order by joined_at,seat_number limit 1;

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

-- Persist a completed result before removing the player who chose End Game.
create or replace function public.game_commit(
  p_actor uuid,p_code text,p_op text,p_revision bigint,p_session uuid,p_version int,p_action_id uuid,
  p_action_type text,p_action jsonb,p_state jsonb,p_public jsonb,p_private jsonb,p_result jsonb,p_dev boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; g public.games; s public.game_sessions; v int; event text;
begin
  select * into r from public.rooms where room_code=p_code for update;
  if not found then return '{"code":"ACCESS_DENIED"}'; end if;
  if not public.room_rate(p_actor,'session',120) then return '{"code":"RATE_LIMITED"}'; end if;
  if r.expires_at<=now() then return '{"code":"ROOM_EXPIRED"}'; end if;
  if r.status='closed' then return '{"code":"ROOM_CLOSED"}'; end if;
  if not exists(select 1 from public.room_players where room_id=r.id and user_id=p_actor and membership_status='active')
    then return '{"code":"ACCESS_DENIED"}'; end if;
  select * into g from public.games where id=r.game_id;
  if not (g.availability='available' or (g.availability='development' and p_dev)) then return '{"code":"GAME_UNAVAILABLE"}'; end if;
  if p_op in ('start','end') and r.host_id is distinct from p_actor then return '{"code":"ACCESS_DENIED"}'; end if;
  select * into s from public.game_sessions where room_id=r.id and status='active';
  if p_op='start' then
    if found then return '{"code":"OK"}'; end if;
    if r.revision <> p_revision then return '{"code":"CONFLICT"}'; end if;
    if (select count(*) from public.room_players where room_id=r.id and membership_status='active') < g.min_players
      or exists(select 1 from public.room_players where room_id=r.id and membership_status='active' and not is_ready)
      then return '{"code":"NOT_READY"}'; end if;
    insert into public.game_sessions(room_id,game_id,status) values(r.id,r.game_id,'active') returning * into s;
    update public.rooms set status='playing' where id=r.id;
    event := 'game_started';
    v := 0;
  else
    if not found or s.id is distinct from p_session then
      if p_op='action' and exists(select 1 from public.game_actions a join public.game_sessions old on old.id=a.session_id
        where a.session_id=p_session and old.room_id=r.id and a.user_id=p_actor and a.action_id=p_action_id)
        then return '{"code":"OK"}'; end if;
      return '{"code":"SESSION_CHANGED"}';
    end if;
    if p_op='end' then
      update public.game_sessions set status='ended',ended_at=now() where id=s.id;
      update public.rooms set status='lobby' where id=r.id;
      update public.room_players set is_ready=(user_id is null or user_id=r.host_id) where room_id=r.id and membership_status='active';
      perform public.room_signal(r.id,'game_ended');
      return '{"code":"OK"}';
    end if;
    if p_op <> 'action' then return '{"code":"INVALID_INPUT"}'; end if;
    if exists(select 1 from public.game_actions where session_id=s.id and user_id=p_actor and action_id=p_action_id) then
      return '{"code":"OK"}';
    end if;
    if s.state_version<>p_version or r.revision<>p_revision then return '{"code":"CONFLICT"}'; end if;
    if exists(select 1 from public.game_results where session_id=s.id) then return '{"code":"GAME_COMPLETE"}'; end if;
    if not (p_action ? 'botActor') then
      update public.room_players set last_seen_at=now() where room_id=r.id and user_id=p_actor;
    end if;
    v := s.state_version+1;
    insert into public.game_actions(session_id,user_id,action_id,action_type,action_payload,state_version)
      values(s.id,p_actor,p_action_id,p_action_type,p_action,v);
    update public.game_sessions set state_version=v where id=s.id;
    event := 'game_state_updated';
  end if;

  insert into public.game_server_states(session_id,state,version) values(s.id,p_state,v)
    on conflict(session_id) do update set state=excluded.state,version=excluded.version;
  insert into public.game_public_states(session_id,state,version) values(s.id,p_public,v)
    on conflict(session_id) do update set state=excluded.state,version=excluded.version;
  delete from public.game_private_states where session_id=s.id;
  insert into public.game_private_states(session_id,user_id,state,version)
    select s.id,m.user_id,p_private->(m.user_id::text),v from public.room_players m
    where m.room_id=r.id and m.membership_status='active' and p_private ? (m.user_id::text);
  if p_result is not null then insert into public.game_results(session_id,result) values(s.id,p_result); end if;
  if g.slug='teen-patti' and p_op='action' and p_action_type in ('tick','choose_mode')
    and p_state->>'phase'='announcement' and (p_state->>'round')::int>1
    then perform public.teen_patti_admit_queued(r.id,s.id); end if;
  if g.slug='poker' and p_state->>'phase' in ('result','waiting') then
    perform public.poker_replace_queued(r.id,s.id);
  end if;
  if p_op='action' and p_action_type='end_game' and p_public->>'phase'='complete'
    and not (p_action ? 'botActor') then
    return public.room_change(p_actor,p_code,'finish_leave',null,null,p_dev);
  end if;
  perform public.room_signal(r.id,event);
  return '{"code":"OK"}';
end $$;
