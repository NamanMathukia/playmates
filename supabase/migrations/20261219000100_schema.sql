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

