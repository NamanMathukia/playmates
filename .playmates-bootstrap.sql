begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 100),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.games (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  description text not null,
  category text not null check (category in ('cards','board','party','strategy','puzzles','quizzes')),
  artwork_key text not null,
  min_players int not null check (min_players >= 2),
  max_players int not null check (max_players between min_players and 16),
  availability text not null check (availability in ('coming-soon','development','available')),
  configuration_schema jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (room_code ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$'),
  game_id uuid not null references public.games,
  host_id uuid references public.profiles on delete set null,
  room_name text not null check (char_length(room_name) between 2 and 50),
  max_players int not null check (max_players between 2 and 16),
  visibility text not null default 'private' check (visibility = 'private'),
  status text not null default 'lobby' check (status in ('lobby','playing','closed')),
  configuration jsonb not null default '{}',
  request_id uuid not null,
  created_by uuid not null,
  revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours',
  unique (created_by, request_id)
);
create index rooms_expiry on public.rooms (expires_at);
create table public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  seat_number int not null check (seat_number between 1 and 16),
  role text not null default 'player' check (role in ('host','player')),
  is_ready boolean not null default false,
  membership_status text not null default 'active' check (membership_status in ('active','left','removed')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  last_seen_at timestamptz not null default now(),
  check ((left_at is null) = (membership_status = 'active')),
  unique (room_id, user_id)
);
create index player_rooms on public.room_players (user_id, joined_at desc) where membership_status = 'active';
create unique index occupied_seat on public.room_players (room_id, seat_number) where membership_status = 'active';
create unique index one_host on public.room_players (room_id) where membership_status = 'active' and role = 'host';

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  game_id uuid not null references public.games,
  status text not null check (status in ('active','ended')),
  state_version int not null default 0 check (state_version >= 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((ended_at is null) = (status = 'active'))
);
create unique index active_session on public.game_sessions(room_id) where status = 'active';
create table public.game_public_states (
  session_id uuid primary key references public.game_sessions on delete cascade,
  state jsonb not null,
  version int not null check (version >= 0),
  updated_at timestamptz not null default now()
);
create table public.game_private_states (
  session_id uuid not null references public.game_sessions on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  state jsonb not null,
  version int not null check (version >= 0),
  updated_at timestamptz not null default now(),
  primary key (session_id,user_id)
);
create table public.game_server_states (
  session_id uuid primary key references public.game_sessions on delete cascade,
  state jsonb not null,
  version int not null check (version >= 0),
  updated_at timestamptz not null default now()
);
create table public.game_actions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  action_id uuid not null,
  action_type text not null,
  action_payload jsonb not null,
  state_version int not null check (state_version > 0),
  created_at timestamptz not null default now(),
  unique (session_id,user_id,action_id),
  unique (session_id,state_version)
);
create table public.game_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid unique not null references public.game_sessions on delete cascade,
  result jsonb not null,
  created_at timestamptz not null default now()
);
create table public.room_rate_limits (
  user_id uuid not null references public.profiles on delete cascade,
  operation text not null,
  window_start timestamptz not null,
  hits int not null check (hits > 0),
  primary key (user_id, operation)
);

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','games','rooms','game_sessions','game_public_states','game_private_states','game_server_states'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',t);
  end loop;
  foreach t in array array['profiles','games','rooms','room_players','game_sessions','game_public_states','game_private_states','game_server_states','game_actions','game_results','room_rate_limits'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select, insert, update, delete on public.%I to service_role',t);
  end loop;
end $$;

create function public.create_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name, avatar_url)
  values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'),''),nullif(btrim(new.raw_user_meta_data->>'name'),''),'Player'),100),
    case when new.raw_user_meta_data->>'avatar_url' ~ '^https://lh[0-9]+[.]googleusercontent[.]com/' then left(new.raw_user_meta_data->>'avatar_url',512) end)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger create_playmates_profile after insert on auth.users for each row execute function public.create_profile();
insert into public.profiles(id,display_name,avatar_url)
select id,left(coalesce(nullif(btrim(raw_user_meta_data->>'full_name'),''),nullif(btrim(raw_user_meta_data->>'name'),''),'Player'),100),
case when raw_user_meta_data->>'avatar_url' ~ '^https://lh[0-9]+[.]googleusercontent[.]com/' then left(raw_user_meta_data->>'avatar_url',512) end from auth.users
on conflict (id) do nothing;

create function public.is_room_member(topic text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rooms r join public.room_players p on p.room_id=r.id
    where topic = 'room:' || r.id::text and p.user_id=(select auth.uid())
      and p.membership_status = 'active' and r.status <> 'closed' and r.expires_at > now()
  );
$$;
revoke all on function public.is_room_member(text) from public, anon;
grant execute on function public.is_room_member(text) to authenticated;

grant select on public.profiles, public.game_public_states,public.game_private_states to authenticated;
create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));

create function public.may_read_session(target uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_sessions s where s.id=target and public.is_room_member('room:' || s.room_id::text));
$$;
revoke all on function public.may_read_session(uuid) from public, anon;
grant execute on function public.may_read_session(uuid) to authenticated;
create policy member_public_state on public.game_public_states for select to authenticated using (public.may_read_session(session_id));
create policy own_private_state on public.game_private_states for select to authenticated using (user_id=(select auth.uid()) and public.may_read_session(session_id));
create policy room_receive on realtime.messages for select to authenticated using (
  extension in ('broadcast','presence') and public.is_room_member((select realtime.topic()))
);
create policy room_presence on realtime.messages for insert to authenticated with check (
  extension = 'presence' and public.is_room_member((select realtime.topic()))
);
revoke all on function public.create_profile(),public.touch_updated_at() from public, anon, authenticated;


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

create function public.game_commit(
  p_actor uuid,p_code text,p_op text,p_revision bigint,p_session uuid,p_version int,p_action_id uuid,
  p_action_type text,p_action jsonb,p_state jsonb,p_public jsonb,p_private jsonb,p_result jsonb,p_dev boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare r public.rooms; g public.games; s public.game_sessions; v int; event text;
begin
  if not public.room_rate(p_actor,'session',120) then return '{"code":"RATE_LIMITED"}'; end if;
  select * into r from public.rooms where room_code=p_code for update;
  if not found then return '{"code":"ACCESS_DENIED"}'; end if;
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
      update public.room_players set is_ready=(user_id=r.host_id) where room_id=r.id and membership_status='active';
      perform public.room_signal(r.id,'game_ended');
      return '{"code":"OK"}';
    end if;
    if p_op <> 'action' then return '{"code":"INVALID_INPUT"}'; end if;
    if exists(select 1 from public.game_actions where session_id=s.id and user_id=p_actor and action_id=p_action_id) then
      return '{"code":"OK"}';
    end if;
    if s.state_version<>p_version or r.revision<>p_revision then return '{"code":"CONFLICT"}'; end if;
    if exists(select 1 from public.game_results where session_id=s.id) then return '{"code":"GAME_COMPLETE"}'; end if;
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
revoke all on function public.game_commit(uuid,text,text,bigint,uuid,int,uuid,text,jsonb,jsonb,jsonb,jsonb,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.game_commit(uuid,text,text,bigint,uuid,int,uuid,text,jsonb,jsonb,jsonb,jsonb,jsonb,boolean) to service_role;


create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles on delete set null,
  message text not null check (char_length(message) between 10 and 1500),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon,authenticated;
grant select,insert,delete on public.feedback to service_role;
create function public.submit_feedback(p_actor uuid,p_message text) returns boolean language plpgsql set search_path = '' as $$
begin
  if not public.room_rate(p_actor,'feedback',3) then return false; end if;
  insert into public.feedback(user_id,message) values(p_actor,p_message);
  return true;
end $$;
revoke all on function public.submit_feedback(uuid,text) from public,anon,authenticated;
grant execute on function public.submit_feedback(uuid,text) to service_role;

insert into public.games (slug,name,description,category,artwork_key,min_players,max_players,availability,configuration_schema) values
('bluff','Bluff','Play your hand close and your poker face closer. Can your friends call your bluff?','cards','bluff',3,8,'coming-soon','{}'),
('mendikot','Mendikot','Team up and chase the tens in this classic trick-taking card game.','cards','mendikot',4,4,'coming-soon','{}'),
('rummy','Rummy','Build sequences, race to finish, and make every draw count.','cards','rummy',2,6,'coming-soon','{}'),
('judgement','Judgement','Call your tricks before the round begins, then play to your prediction.','cards','judgement',3,6,'coming-soon','{}'),
('multiplayer-test','Multiplayer Test Room','Open a private table and try a synchronized counter with friends.','party','lab',2,8,'development','{"target":{"minimum":5,"maximum":100,"default":20}}')
on conflict (slug) do update set name=excluded.name,description=excluded.description,category=excluded.category,artwork_key=excluded.artwork_key,min_players=excluded.min_players,max_players=excluded.max_players,availability=excluded.availability,configuration_schema=excluded.configuration_schema;

commit;
