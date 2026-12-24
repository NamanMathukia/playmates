create table public.friendships (
  player_low uuid not null references public.profiles on delete cascade,
  player_high uuid not null references public.profiles on delete cascade,
  requested_by uuid not null,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (player_low, player_high),
  check (player_low < player_high and requested_by in (player_low, player_high))
);
create index friendships_high on public.friendships(player_high);

create table public.friend_game_invites (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  room_id uuid not null references public.rooms on delete cascade,
  expires_at timestamptz not null,
  unique (sender, recipient, room_id),
  check (sender <> recipient)
);
create index friend_game_invites_recipient on public.friend_game_invites(recipient, expires_at);

alter table public.friendships enable row level security;
alter table public.friend_game_invites enable row level security;
revoke all on public.friendships, public.friend_game_invites from public, anon, authenticated;
grant select, insert, update, delete on public.friendships, public.friend_game_invites to service_role;

create function public.friend_snapshot(p_actor uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'code','OK',
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'username',p.username,'status',
        case when f.accepted then 'friend' when f.requested_by=p_actor then 'sent' else 'received' end)
        order by lower(p.username))
      from public.friendships f join public.profiles p
        on p.id=case when f.player_low=p_actor then f.player_high else f.player_low end
      where p_actor in (f.player_low,f.player_high)
    ),'[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id',i.id,'username',p.username,'game',g.name,'room',r.room_name)
        order by i.expires_at desc)
      from public.friend_game_invites i
      join public.rooms r on r.id=i.room_id
      join public.games g on g.id=r.game_id
      join public.profiles p on p.id=i.sender
      join public.room_players member on member.room_id=r.id and member.user_id=i.sender
      where i.recipient=p_actor and i.expires_at>now() and r.expires_at>now() and r.status<>'closed'
        and member.membership_status='active'
    ),'[]'::jsonb));
$$;

create function public.friend_command(
  p_actor uuid, p_op text, p_target uuid, p_username text, p_room text, p_dev boolean
) returns jsonb language plpgsql set search_path='' as $$
declare peer uuid; low_id uuid; high_id uuid; r public.rooms; invite public.friend_game_invites; answer jsonb;
begin
  if not public.room_rate(p_actor,'friends',30) then return '{"code":"RATE_LIMITED"}'; end if;
  if p_op in ('join_invite','dismiss_invite') then
    select * into invite from public.friend_game_invites
      where id=p_target and recipient=p_actor for update;
    if not found then return '{"code":"INVALID_INVITE"}'; end if;
    if p_op='dismiss_invite' then
      delete from public.friend_game_invites where id=invite.id;
      return '{"code":"OK"}';
    end if;
    if invite.expires_at<=now() then return '{"code":"INVALID_INVITE"}'; end if;
    select * into r from public.rooms where id=invite.room_id;
    if not found or not exists(select 1 from public.room_players
      where room_id=r.id and user_id=invite.sender and membership_status='active')
      then return '{"code":"INVALID_INVITE"}'; end if;
    answer := public.room_admit(p_actor,r.room_code,p_dev,true);
    if answer->>'code' in ('JOINED','ALREADY_MEMBER') then
      delete from public.friend_game_invites where id=invite.id;
    end if;
    return answer || jsonb_build_object('roomCode',r.room_code);
  end if;

  if p_op='request' then
    select id into peer from public.profiles where lower(username)=lower(p_username);
  else
    peer := p_target;
  end if;
  if peer is null or peer=p_actor then return '{"code":"INVALID_INPUT"}'; end if;
  low_id := least(peer,p_actor);
  high_id := greatest(peer,p_actor);
  if p_op='request' then
    insert into public.friendships (player_low,player_high,requested_by)
      values (low_id,high_id,p_actor) on conflict do nothing;
  elsif p_op='accept' then
    update public.friendships set accepted=true where player_low=low_id and player_high=high_id
      and requested_by=peer;
    if not found then return '{"code":"ACCESS_DENIED"}'; end if;
  elsif p_op='remove' then
    perform 1 from public.friendships where player_low=low_id and player_high=high_id for update;
    delete from public.friend_game_invites where (sender=p_actor and recipient=peer)
      or (sender=peer and recipient=p_actor);
    delete from public.friendships where player_low=low_id and player_high=high_id;
  elsif p_op='invite' then
    perform 1 from public.friendships where player_low=low_id and player_high=high_id and accepted for update;
    if not found then return '{"code":"ACCESS_DENIED"}'; end if;
    select rooms.* into r from public.rooms rooms join public.room_players m on m.room_id=rooms.id
      where rooms.room_code=p_room and m.user_id=p_actor and m.membership_status='active'
        and rooms.expires_at>now() and rooms.status='lobby';
    if not found then return '{"code":"ACCESS_DENIED"}'; end if;
    if exists(select 1 from public.room_players where room_id=r.id and user_id=peer and membership_status='active')
      then return '{"code":"ALREADY_MEMBER"}'; end if;
    delete from public.friend_game_invites where sender=p_actor and expires_at<=now();
    insert into public.friend_game_invites(sender,recipient,room_id,expires_at)
      values(p_actor,peer,r.id,least(r.expires_at,now()+interval '15 minutes'))
      on conflict(sender,recipient,room_id) do nothing;
  else return '{"code":"INVALID_INPUT"}';
  end if;
  return '{"code":"OK"}';
end $$;

revoke all on function public.friend_snapshot(uuid),
  public.friend_command(uuid,text,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.friend_snapshot(uuid),
  public.friend_command(uuid,text,uuid,text,text,boolean) to service_role;
