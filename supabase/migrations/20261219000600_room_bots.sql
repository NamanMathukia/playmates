alter table public.room_players alter column user_id drop not null;
alter table public.room_players add column bot_difficulty text;
alter table public.room_players add constraint room_player_controller check (
  (user_id is not null and bot_difficulty is null) or
  (user_id is null and bot_difficulty is not null and bot_difficulty in ('easy','medium','hard')
    and role='player' and is_ready)
);

create function public.room_manage_bot(p_actor uuid,p_code text,p_op text,p_difficulty text,p_target uuid)
returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; seat int;
begin
  if not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.host_id is distinct from p_actor or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug='do-teen-panch')
    then return '{"code":"ACCESS_DENIED"}'; end if;
  if r.status<>'lobby' then return '{"code":"GAME_STARTED"}'; end if;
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

create function public.game_commit_bot(
  p_requester uuid,p_bot uuid,p_code text,p_revision bigint,p_session uuid,p_version int,p_action_id uuid,
  p_action_type text,p_action jsonb,p_state jsonb,p_public jsonb,p_private jsonb,p_result jsonb,
  p_grace_ms int,p_delay_ms int
) returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; seat public.room_players; s public.game_sessions; phase text; active text;
begin
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.status<>'playing' or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug='do-teen-panch')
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

revoke all on function public.room_manage_bot(uuid,text,text,text,uuid),
  public.game_commit_bot(uuid,uuid,text,bigint,uuid,int,uuid,text,jsonb,jsonb,jsonb,jsonb,jsonb,int,int)
  from public,anon,authenticated;
grant execute on function public.room_manage_bot(uuid,text,text,text,uuid),
  public.game_commit_bot(uuid,uuid,text,bigint,uuid,int,uuid,text,jsonb,jsonb,jsonb,jsonb,jsonb,int,int)
  to service_role;


create or replace function public.room_change(p_actor uuid,p_code text,p_op text,p_target uuid default null,p_ready boolean default null,p_dev boolean default false)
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


create or replace function public.room_snapshot(p_actor uuid,p_code text,p_dev boolean) returns jsonb language sql stable set search_path = '' as $$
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
        'players',(select jsonb_agg(jsonb_build_object('id',coalesce(m.user_id,m.id),'name',coalesce(pr.display_name,'Bot '||m.seat_number),'avatar',pr.avatar_url,'botDifficulty',m.bot_difficulty,
          'seat',m.seat_number,'ready',m.is_ready,'lastSeen',m.last_seen_at) order by m.seat_number)
          from public.room_players m left join public.profiles pr on pr.id=m.user_id where m.room_id=r.id and m.membership_status='active'),
        'session',(select jsonb_build_object('id',s.id,'version',s.state_version,'updatedAt',s.updated_at,'publicState',pub.state,'privateState',priv.state)
          from public.game_sessions s join public.game_public_states pub on pub.session_id=s.id
          left join public.game_private_states priv on priv.session_id=s.id and priv.user_id=p_actor
          where s.room_id=r.id and s.status='active'))
    end
    from public.rooms r join public.games g on g.id=r.game_id
    left join public.room_players p on p.room_id=r.id and p.user_id=p_actor where r.room_code=p_code
  ),'{"code":"ACCESS_DENIED"}');
$$;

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
  perform public.room_signal(r.id,event);
  return '{"code":"OK"}';
end $$;
create table public.game_bot_leases (
  session_id uuid primary key references public.game_sessions on delete cascade,
  version int not null,
  expires_at timestamptz not null
);
alter table public.game_bot_leases enable row level security;
revoke all on public.game_bot_leases from public,anon,authenticated;
grant select,insert,update,delete on public.game_bot_leases to service_role;

create function public.room_claim_bot(p_actor uuid,p_code text,p_session uuid,p_version int)
returns boolean language plpgsql set search_path='' as $$
declare claimed uuid;
begin
  insert into public.game_bot_leases as lease(session_id,version,expires_at)
  select s.id,s.state_version,clock_timestamp()+interval '2 seconds'
  from public.game_sessions s join public.rooms r on r.id=s.room_id
  join public.room_players p on p.room_id=r.id
  where s.id=p_session and s.state_version=p_version and s.status='active'
    and r.room_code=p_code and r.status='playing' and r.expires_at>now()
    and p.user_id=p_actor and p.membership_status='active'
    and not exists(select 1 from public.game_results results where results.session_id=s.id)
  on conflict(session_id) do update set version=excluded.version,expires_at=excluded.expires_at
    where lease.version<excluded.version or (lease.version=excluded.version and lease.expires_at<=clock_timestamp())
  returning session_id into claimed;
  return claimed is not null;
end $$;
revoke all on function public.room_claim_bot(uuid,text,uuid,int) from public,anon,authenticated;
grant execute on function public.room_claim_bot(uuid,text,uuid,int) to service_role;
