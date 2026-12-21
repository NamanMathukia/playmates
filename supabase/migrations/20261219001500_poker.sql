insert into public.games (slug,name,description,category,artwork_key,min_players,max_players,availability,configuration_schema)
values ('poker','Poker','No-Limit Texas Hold’em with free virtual playpoints.','cards','poker',2,10,'available','{}')
on conflict(slug) do update set availability=excluded.availability,description=excluded.description,
  min_players=excluded.min_players,max_players=excluded.max_players;

alter table public.room_players add column poker_inherits_stack boolean not null default false;

create table public.poker_spectators (
  room_id uuid not null references public.rooms on delete cascade,
  player_id uuid not null references public.profiles on delete cascade,
  primary key(room_id,player_id)
);
create table public.poker_hands (
  session_id uuid not null references public.game_sessions on delete cascade,
  hand_number int not null,
  summary jsonb not null,
  primary key(session_id,hand_number)
);
create table public.poker_hand_players (
  session_id uuid not null,
  hand_number int not null,
  player_id uuid not null references public.profiles on delete cascade,
  summary jsonb not null,
  showdown boolean not null,
  primary key(session_id,hand_number,player_id),
  foreign key(session_id,hand_number) references public.poker_hands on delete cascade
);
create index poker_hand_players_by_player on public.poker_hand_players(player_id);
alter table public.poker_spectators enable row level security;
alter table public.poker_hands enable row level security;
alter table public.poker_hand_players enable row level security;
revoke all on public.poker_spectators,public.poker_hands,public.poker_hand_players from public,anon,authenticated;
grant select,insert,update,delete on public.poker_spectators,public.poker_hands,public.poker_hand_players to service_role;

create function public.poker_archive_hand() returns trigger language plpgsql set search_path='' as $$
declare hand jsonb; v_hand_no int;
begin
  if new.state->>'phase'<>'result' or not exists(
    select 1 from public.game_sessions s join public.games g on g.id=s.game_id
    where s.id=new.session_id and g.slug='poker'
  ) then return new; end if;
  hand := new.state->'history'->-1;
  if hand is null then return new; end if;
  v_hand_no := (hand->>'number')::int;
  insert into public.poker_hands values(new.session_id,v_hand_no,hand)
    on conflict(session_id,hand_number) do update set summary=excluded.summary;
  insert into public.poker_hand_players
    select new.session_id,v_hand_no,p.id,payload||coalesce(new.state->'privateRanks'->(p.id::text),'{}'),(hand->>'showdown')::boolean and not (payload->>'folded')::boolean
    from jsonb_array_elements(hand->'players') payload
    join public.profiles p on p.id=(payload->>'id')::uuid
    on conflict do nothing;
  return new;
end $$;
create trigger poker_archive_hand after insert or update on public.game_server_states
  for each row execute function public.poker_archive_hand();

create function public.poker_profile_summary(p_actor uuid) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'played',count(*),'won',count(*) filter(where (summary->>'won')::bigint>0),
    'net',coalesce(sum((summary->>'net')::bigint),0),'biggest',coalesce(max((summary->>'won')::bigint),0),
    'showdowns',count(*) filter(where showdown),'showdownWins',count(*) filter(where showdown and (summary->>'won')::bigint>0),
    'folded',count(*) filter(where (summary->>'folded')::boolean),
    'vpip',count(*) filter(where (summary->>'vpip')::boolean),'pfr',count(*) filter(where (summary->>'pfr')::boolean),
    'best',(array_agg(summary->>'category' order by (summary->>'strength')::int desc nulls last))[1],
    'contributed',coalesce(sum((summary->>'contributed')::bigint),0),'awarded',coalesce(sum((summary->>'won')::bigint),0))
  from public.poker_hand_players where player_id=p_actor;
$$;

create function public.room_watch_poker(p_actor uuid,p_code text) returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms;
begin
  if not public.room_rate(p_actor,'invite',20) then return '{"code":"RATE_LIMITED"}'; end if;
  select rooms.* into r from public.rooms rooms join public.games g on g.id=rooms.game_id
    where rooms.room_code=p_code and g.slug='poker' for update of rooms;
  if not found or r.expires_at<=now() or r.status='closed' or not coalesce((r.configuration->>'spectators')::boolean,true)
    then return '{"code":"ACCESS_DENIED"}'; end if;
  if exists(select 1 from public.room_players where room_id=r.id and user_id=p_actor and membership_status='removed')
    then return '{"code":"PLAYER_REMOVED"}'; end if;
  if exists(select 1 from public.room_players where room_id=r.id and user_id=p_actor and membership_status='active')
    then return jsonb_build_object('code','ALREADY_MEMBER','status',r.status); end if;
  insert into public.poker_spectators values(r.id,p_actor) on conflict do nothing;
  return jsonb_build_object('code','JOINED','status',r.status);
end $$;

create function public.poker_replace_queued(p_room uuid,p_session uuid) returns void language plpgsql set search_path='' as $$
declare invitation public.bluff_seat_invites; previous public.room_players;
begin
  for invitation in select * from public.bluff_seat_invites
    where room_id=p_room and session_id=p_session and queued_at is not null order by queued_at,player_id
  loop
    select * into previous from public.room_players where id=invitation.seat_id and room_id=p_room
      and membership_status='active' and role<>'host';
    if not found or exists(select 1 from public.room_players where room_id=p_room
      and user_id=invitation.player_id and membership_status in ('active','removed')) then continue; end if;
    delete from public.bluff_seat_invites where room_id=p_room and player_id=invitation.player_id;
    if previous.user_id is null then delete from public.room_players where id=previous.id;
    else
      update public.room_players set membership_status='removed',left_at=now() where id=previous.id;
      delete from public.game_private_states where session_id=p_session and user_id=previous.user_id;
    end if;
    insert into public.room_players(room_id,user_id,seat_number,is_ready,poker_inherits_stack)
      values(p_room,invitation.player_id,previous.seat_number,true,true)
      on conflict(room_id,user_id) do update set seat_number=excluded.seat_number,role='player',is_ready=true,
        membership_status='active',joined_at=now(),left_at=null,last_seen_at=now(),poker_inherits_stack=true;
    delete from public.poker_spectators where room_id=p_room and player_id=invitation.player_id;
    perform public.room_signal(p_room,'player_joined');
  end loop;
end $$;

create function public.poker_room_history(p_actor uuid,p_code text,p_before int) returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(h.summary order by h.hand_number desc),'[]')
  from (
    select ph.summary,ph.hand_number from public.rooms r
    join public.game_sessions s on s.room_id=r.id and s.status='active'
    join public.poker_hands ph on ph.session_id=s.id
    where r.room_code=p_code and r.expires_at>now() and r.status='playing'
      and (p_before is null or ph.hand_number<p_before)
      and (exists(select 1 from public.room_players rp where rp.room_id=r.id
        and rp.user_id=p_actor and rp.membership_status='active')
        or exists(select 1 from public.poker_spectators ps where ps.room_id=r.id and ps.player_id=p_actor))
    order by ph.hand_number desc limit 20
  ) h;
$$;

revoke all on function public.poker_archive_hand(),public.poker_profile_summary(uuid),public.room_watch_poker(uuid,text),
  public.poker_replace_queued(uuid,uuid),public.poker_room_history(uuid,text,int) from public,anon,authenticated;
grant execute on function public.poker_archive_hand(),public.poker_profile_summary(uuid),public.room_watch_poker(uuid,text),
  public.poker_replace_queued(uuid,uuid),public.poker_room_history(uuid,text,int) to service_role;

create or replace function public.room_snapshot(p_actor uuid,p_code text,p_dev boolean) returns jsonb language sql stable set search_path = '' as $$
  select coalesce((
    select case
      when p.membership_status='removed' then '{"code":"PLAYER_REMOVED"}'::jsonb
      when p.membership_status is distinct from 'active' and watcher.player_id is null then '{"code":"ACCESS_DENIED"}'::jsonb
      when r.expires_at<=now() then '{"code":"ROOM_EXPIRED"}'::jsonb
      when r.status='closed' then '{"code":"ROOM_CLOSED"}'::jsonb
      when not (g.availability='available' or (g.availability='development' and p_dev)) then '{"code":"GAME_UNAVAILABLE"}'::jsonb
      else jsonb_build_object(
        'code','OK','id',r.id,'roomCode',r.room_code,'name',r.room_name,'gameSlug',g.slug,
        'status',r.status,'hostId',r.host_id,'capacity',r.max_players,'minimum',g.min_players,
        'revision',r.revision,'me',p_actor,'reaction',r.reaction,'spectator',p.membership_status is distinct from 'active','configuration',r.configuration,'expiresAt',r.expires_at,
        'players',(select jsonb_agg(jsonb_build_object('id',coalesce(m.user_id,m.id),'name',coalesce(pr.username,'Bot '||m.seat_number),'avatar',null,'avatarStyle',pr.avatar_style,'botDifficulty',m.bot_difficulty,
          'seat',m.seat_number,'inheritsStack',m.poker_inherits_stack,'ready',m.is_ready,'lastSeen',m.last_seen_at) order by m.seat_number)
          from public.room_players m left join public.profiles pr on pr.id=m.user_id where m.room_id=r.id and m.membership_status='active'),
        'session',(select jsonb_build_object('id',s.id,'version',s.state_version,'updatedAt',s.updated_at,'publicState',pub.state,'privateState',case when p.membership_status='active' then priv.state else null end)
          from public.game_sessions s join public.game_public_states pub on pub.session_id=s.id
          left join public.game_private_states priv on priv.session_id=s.id and priv.user_id=p_actor
          where s.room_id=r.id and s.status='active'))
    end
    from public.rooms r join public.games g on g.id=r.game_id
    left join public.room_players p on p.room_id=r.id and p.user_id=p_actor left join public.poker_spectators watcher on watcher.room_id=r.id and watcher.player_id=p_actor where r.room_code=p_code
  ),'{"code":"ACCESS_DENIED"}');
$$;

create or replace function public.room_admit(p_actor uuid,p_code text,p_dev boolean,p_admit boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; g public.games; member text; occupied int; seat int; invitation public.bluff_seat_invites; current_phase text;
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
  if r.status='playing' and g.slug='poker' then
    select i.* into invitation from public.bluff_seat_invites i join public.game_sessions s on s.id=i.session_id
      where i.room_id=r.id and i.player_id=p_actor and s.status='active';
    if found then
      if not p_admit then return '{"code":"SEAT_AVAILABLE"}'; end if;
      update public.bluff_seat_invites set queued_at=now() where room_id=r.id and player_id=p_actor;
      select state->>'phase' into current_phase from public.game_public_states where session_id=invitation.session_id;
      if current_phase in ('result','waiting') then
        perform public.poker_replace_queued(r.id,invitation.session_id);
        if exists(select 1 from public.room_players where room_id=r.id and user_id=p_actor and membership_status='active')
          then return '{"code":"JOINED","status":"playing"}'; end if;
      end if;
      return '{"code":"WAITING_FOR_ROUND"}';
    end if;
  end if;
  if r.status='playing' and g.slug='teen-patti' then return public.room_teen_patti_queue(r.id,p_actor,p_admit); end if;
  if r.status='playing' and g.slug in ('bluff','mangoose','rummy') then return public.room_bluff_claim(r.id,p_actor,p_admit); end if;
  if r.status='playing' and g.slug<>'poker' and not (g.slug='mendikot' and exists(
    select 1 from public.game_sessions s join public.game_public_states p on p.session_id=s.id
    where s.room_id=r.id and s.status='active' and p.state->>'phase'='vote'
  )) then return '{"code":"GAME_STARTED"}'; end if;
  select count(*) into occupied from public.room_players where room_id=r.id and membership_status='active';
  if occupied >= r.max_players then
    if g.slug='poker' and p_admit and coalesce((r.configuration->>'spectators')::boolean,true) then
      insert into public.poker_spectators values(r.id,p_actor) on conflict do nothing;
      return jsonb_build_object('code','JOINED','status',r.status);
    end if;
    return jsonb_build_object('code','ROOM_FULL','game',g.name,'slug',g.slug,'count',occupied,'capacity',r.max_players);
  end if;
  if not p_admit then return '{"code":"SEAT_AVAILABLE"}'; end if;
  select s into seat from generate_series(1,r.max_players) s
    where not exists(select 1 from public.room_players p where p.room_id=r.id and p.seat_number=s and p.membership_status='active') order by s limit 1;
  insert into public.room_players(room_id,user_id,seat_number) values(r.id,p_actor,seat)
  on conflict(room_id,user_id) do update set seat_number=excluded.seat_number,role='player',
    membership_status='active',is_ready=false,joined_at=now(),left_at=null,last_seen_at=now(),poker_inherits_stack=false;
  delete from public.poker_spectators where room_id=r.id and player_id=p_actor;
  perform public.room_signal(r.id,'player_joined');
  return jsonb_build_object('code','JOINED','status',r.status);
end $$;

create or replace function public.room_bluff_authorize(p_actor uuid,p_code text,p_target uuid,p_username text)
returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; s uuid; occupant public.room_players; replacement uuid;
begin
  if not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.host_id is distinct from p_actor or r.status<>'playing' or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug in ('bluff','mangoose','rummy','teen-patti','poker'))
    then return '{"code":"ACCESS_DENIED"}'; end if;
  select id into s from public.game_sessions where room_id=r.id and status='active'
    and not exists(select 1 from public.game_results where session_id=game_sessions.id);
  if not found then return '{"code":"GAME_COMPLETE"}'; end if;
  select * into occupant from public.room_players where room_id=r.id and coalesce(user_id,id)=p_target and membership_status='active';
  if not found or occupant.user_id=p_actor or (occupant.user_id is not null and occupant.last_seen_at>now()-interval '30 seconds'
    and not exists(select 1 from public.games where id=r.game_id and slug='poker'))
    then return '{"code":"CONFLICT"}'; end if;
  if occupant.user_id is not null and exists(select 1 from public.games where id=r.game_id and slug='teen-patti')
    then return '{"code":"CONFLICT"}'; end if;
  select id into replacement from public.profiles where lower(username)=lower(p_username);
  if replacement is null or exists(select 1 from public.room_players where room_id=r.id and user_id=replacement and membership_status in ('active','removed'))
    then return '{"code":"INVALID_INPUT"}'; end if;

  delete from public.bluff_seat_invites where room_id=r.id and (seat_id=occupant.id or player_id=replacement);
  insert into public.bluff_seat_invites(room_id,session_id,player_id,seat_id)
    values(r.id,s,replacement,occupant.id);
  return '{"code":"OK"}';
end $$;

create or replace function public.room_manage_bot(p_actor uuid,p_code text,p_op text,p_difficulty text,p_target uuid)
returns jsonb language plpgsql set search_path='' as $$
declare r public.rooms; seat int; poker boolean;
begin
  if not public.room_rate(p_actor,'lobby',60) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found or r.host_id is distinct from p_actor or r.expires_at<=now()
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot','bluff','mangoose','rummy','teen-patti','poker'))
    then return '{"code":"ACCESS_DENIED"}'; end if;
  poker := exists(select 1 from public.games where id=r.game_id and slug='poker');
  if poker and not coalesce((r.configuration->>'bots')::boolean,true) then return '{"code":"ACCESS_DENIED"}'; end if;
  if r.status<>'lobby' and not (poker and (p_op='add_bot' or exists(
    select 1 from public.game_sessions s join public.game_public_states p on p.session_id=s.id
    where s.room_id=r.id and s.status='active' and p.state->>'phase' in ('result','waiting')
  ))) and not (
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
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot','bluff','mangoose','rummy','teen-patti','poker'))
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
  if exists(select 1 from public.games where id=r.game_id and slug='poker') then
    if seat.user_id is not null or active is distinct from p_bot::text or phase not in ('preflop','flop','turn','river')
      then return '{"code":"INVALID_ACTION"}'; end if;
  elsif exists(select 1 from public.games where id=r.game_id and slug='teen-patti') then
    if seat.user_id is not null or active is distinct from p_bot::text or phase not in ('play','sideshow')
      then return '{"code":"INVALID_ACTION"}'; end if;
  elsif phase='vote' then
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
  if (m.membership_status is distinct from 'active') and exists(
    select 1 from public.poker_spectators where room_id=r.id and player_id=p_actor)
    and p_op in ('heartbeat','leave') then
    if p_op='leave' then delete from public.poker_spectators where room_id=r.id and player_id=p_actor; end if;
    return '{"code":"OK"}';
  end if;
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
      if r.status='playing' and exists(select 1 from public.games where id=r.game_id and slug in ('bluff','mangoose','rummy','teen-patti'))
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
      if r.status='playing' and coalesce((r.configuration->>'bots')::boolean,true)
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
  perform public.room_signal(r.id,event);
  return '{"code":"OK"}';
end $$;
