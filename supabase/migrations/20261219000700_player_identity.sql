-- Preserve profile IDs and every dependent relationship. Existing profiles keep their data.
alter table public.profiles drop constraint profiles_id_fkey;
drop trigger if exists create_playmates_profile on auth.users;
alter table public.profiles add column username text;
alter table public.profiles add column recovery_hash text check (recovery_hash ~ '^[a-f0-9]{64}$');
alter table public.profiles add column avatar_style text not null default 'violet'
  check (avatar_style in ('violet','mint','amber','rose'));
alter table public.profiles add column last_active_at timestamptz not null default now();

create function public.valid_player_username(candidate text) returns boolean
language sql immutable set search_path='' as $$
  select candidate ~ '^[A-Za-z0-9_]{3,20}$'
    and lower(candidate) !~ '^(bot|legacy_)'
    and lower(candidate) not in ('admin','administrator','moderator','system','support','playmates','guest','anonymous','root');
$$;
-- Reserve existing valid names deterministically. Conflicts get independent legacy handles.
with ranked as (
  select id, btrim(display_name) as candidate,
    row_number() over (partition by lower(btrim(display_name)) order by created_at,id) as position
  from public.profiles
)
update public.profiles p set username=case
  when r.position=1 and public.valid_player_username(r.candidate) then r.candidate
  else 'legacy_'||substr(translate(r.id::text,'-',''),1,13)
end from ranked r where p.id=r.id;
-- Resolve even an unlikely UUID-prefix collision without merging any accounts.
do $$
declare p record; suffix bigint:=0; candidate text;
begin
  for p in select id,row_number() over(partition by lower(username) order by created_at,id) as position from public.profiles loop
    if p.position>1 then
      loop
        suffix:=suffix+1;
        candidate:='legacy_'||lpad(suffix::text,13,'0');
        exit when not exists(select 1 from public.profiles where username=candidate);
      end loop;
      update public.profiles set username=candidate where id=p.id;
    end if;
  end loop;
end $$;
alter table public.profiles alter column username set not null;
alter table public.profiles add constraint profile_username_format check (username ~ '^[A-Za-z0-9_]{3,20}$');
create unique index profiles_username_unique on public.profiles(lower(username));

create table public.player_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  player_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  renewed_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '365 days'
);
create index player_sessions_by_player on public.player_sessions(player_id);
create index player_sessions_expiry on public.player_sessions(expires_at);
create table public.player_identity_limits (
  bucket text primary key,
  started_at timestamptz not null,
  hits int not null
);
create index player_identity_limits_expiry on public.player_identity_limits(started_at);
alter table public.player_sessions enable row level security;
alter table public.player_identity_limits enable row level security;
revoke all on public.player_sessions,public.player_identity_limits from public,anon,authenticated;
grant select,insert,update,delete on public.player_sessions,public.player_identity_limits to service_role;
-- Legacy provider tokens no longer grant browser access to player data or private rooms.
revoke all on public.profiles,public.game_public_states,public.game_private_states from anon,authenticated;
drop policy if exists own_profile on public.profiles;
drop policy if exists member_public_state on public.game_public_states;
drop policy if exists own_private_state on public.game_private_states;
drop policy if exists room_receive on realtime.messages;
drop policy if exists room_presence on realtime.messages;
revoke execute on function public.is_room_member(text),public.may_read_session(uuid) from authenticated;

create function public.player_identity_rate(p_bucket text,p_limit int,p_seconds int)
returns boolean language plpgsql set search_path='' as $$
declare count_hits int;
begin
  insert into public.player_identity_limits as l values (p_bucket,now(),1)
  on conflict(bucket) do update set
    hits=case when l.started_at<=now()-make_interval(secs=>p_seconds) then 1 else least(l.hits+1,10000) end,
    started_at=case when l.started_at<=now()-make_interval(secs=>p_seconds) then now() else l.started_at end
  returning hits into count_hits;
  return count_hits<=p_limit;
end $$;

create function public.player_identity_create(p_name text,p_avatar text,p_recovery text,p_token text)
returns uuid language plpgsql set search_path='' as $$
declare player uuid;
begin
  if not public.valid_player_username(p_name) then return null; end if;
  insert into public.profiles(id,username,display_name,avatar_style,recovery_hash)
    values(gen_random_uuid(),p_name,p_name,p_avatar,p_recovery)
    on conflict (lower(username)) do nothing returning id into player;
  if player is null then return null; end if;
  insert into public.player_sessions(token_hash,player_id) values(p_token,player);
  delete from public.player_sessions where token_hash in
    (select token_hash from public.player_sessions where expires_at<=now() order by expires_at limit 50 for update skip locked);
  delete from public.player_identity_limits where bucket in
    (select bucket from public.player_identity_limits where started_at<now()-interval '1 day' order by started_at limit 50 for update skip locked);
  return player;
end $$;

create function public.player_identity_recover(p_player uuid,p_recovery text,p_token text,p_revoke boolean)
returns boolean language plpgsql set search_path='' as $$
begin
  perform 1 from public.profiles where id=p_player and recovery_hash=p_recovery for update;
  if not found then return false; end if;
  if p_revoke then delete from public.player_sessions where player_id=p_player; end if;
  insert into public.player_sessions(token_hash,player_id) values(p_token,p_player);
  update public.profiles set last_active_at=now() where id=p_player;
  return true;
end $$;

create function public.player_session_renew(p_token text)
returns timestamptz language plpgsql set search_path='' as $$
declare deadline timestamptz; player uuid;
begin
  select player_id into player from public.player_sessions where token_hash=p_token and expires_at>now();
  if not found then return null; end if;
  perform 1 from public.profiles where id=player for update;
  update public.player_sessions set renewed_at=now(),expires_at=now()+interval '365 days'
    where token_hash=p_token and expires_at>now() and renewed_at<now()-interval '1 day'
    returning expires_at,player_id into deadline,player;
  if player is not null then update public.profiles set last_active_at=now() where id=player; end if;
  if deadline is null then select expires_at into deadline from public.player_sessions where token_hash=p_token and expires_at>now(); end if;
  return deadline;
end $$;

revoke all on function public.player_identity_rate(text,int,int),public.player_identity_create(text,text,text,text),
  public.player_identity_recover(uuid,text,text,boolean),public.player_session_renew(text) from public,anon,authenticated;
grant execute on function public.player_identity_rate(text,int,int),public.player_identity_create(text,text,text,text),
  public.player_identity_recover(uuid,text,text,boolean),public.player_session_renew(text) to service_role;

alter table public.rooms add column reaction jsonb;
create or replace function public.room_signal(p_room uuid,p_event text)
returns void language plpgsql set search_path='' as $$
begin
  update public.rooms set revision=revision+1 where id=p_room;
end $$;
create or replace function public.room_react(p_actor uuid,p_code text,p_emoji text) returns jsonb
language plpgsql set search_path='' as $$
declare target uuid;
begin
  if p_emoji not in ('😂','😎','😮','👏','🔥','😭','🤔','🙌') then return '{"code":"INVALID_ACTION"}'; end if;
  select r.id into target from public.rooms r join public.room_players p on p.room_id=r.id
  where r.room_code=p_code and r.status='playing' and r.expires_at>now()
    and p.user_id=p_actor and p.membership_status='active' for update of r;
  if not found then return '{"code":"ACCESS_DENIED"}'; end if;
  if not public.room_rate(p_actor,'reaction',12) then return '{"code":"RATE_LIMITED"}'; end if;
  update public.rooms set reaction=jsonb_build_object('player',p_actor,'emoji',p_emoji,
    'until',floor(extract(epoch from clock_timestamp()+interval '3 seconds')*1000)::bigint),
    revision=revision+1 where id=target;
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
        'revision',r.revision,'me',p_actor,'reaction',r.reaction,'configuration',r.configuration,'expiresAt',r.expires_at,
        'players',(select jsonb_agg(jsonb_build_object('id',coalesce(m.user_id,m.id),'name',coalesce(pr.username,'Bot '||m.seat_number),'avatar',null,'avatarStyle',pr.avatar_style,'botDifficulty',m.bot_difficulty,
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

create function public.player_username_availability(p_names text[])
returns text[] language sql stable set search_path='' as $$
  select coalesce(array_agg(lower(p.username)),'{}')
  from public.profiles p where lower(p.username)=any(array(select lower(name) from unnest(p_names) name));
$$;
create function public.player_recovery_lookup(p_name text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',id,'hash',recovery_hash)
  from public.profiles where lower(username)=lower(p_name);
$$;
create function public.player_identity_manage(p_token text,p_op text,p_value text)
returns boolean language plpgsql set search_path='' as $$
declare actor uuid;
begin
  select player_id into actor from public.player_sessions where token_hash=p_token and expires_at>now();
  if not found then return false; end if;
  perform 1 from public.profiles where id=actor for update;
  if not exists(select 1 from public.player_sessions where token_hash=p_token and expires_at>now()) then return false; end if;
  case p_op
    when 'avatar' then update public.profiles set avatar_style=p_value where id=actor;
    when 'regenerate' then update public.profiles set recovery_hash=p_value where id=actor;
    when 'revoke_others' then delete from public.player_sessions where player_id=actor and token_hash<>p_token;
    else return false;
  end case;
  return true;
end $$;
create function public.player_match_summary(p_actor uuid) returns jsonb
language sql stable set search_path='' as $$
  with completed as (
    select result,created_at from public.game_results
    where result->>'status'='complete'
      and jsonb_path_exists(result,'$.history[*].scores[*] ? (@.id == $id)',jsonb_build_object('id',p_actor::text))
  )
  select jsonb_build_object('played', count(*),
    'won', count(*) filter (where result->'winners' ? p_actor::text),
    'recent', coalesce((select jsonb_agg(entry order by date desc)
      from (select created_at as date,jsonb_build_object('date',created_at,
        'won',result->'winners' ? p_actor::text,'rounds',jsonb_array_length(result->'history')) as entry
        from completed order by created_at desc limit 10) recent),'[]'::jsonb))
  from completed;
$$;
revoke all on function public.player_username_availability(text[]),public.player_recovery_lookup(text),
  public.player_identity_manage(text,text,text),public.player_match_summary(uuid) from public,anon,authenticated;
grant execute on function public.player_username_availability(text[]),public.player_recovery_lookup(text),
  public.player_identity_manage(text,text,text),public.player_match_summary(uuid) to service_role;
