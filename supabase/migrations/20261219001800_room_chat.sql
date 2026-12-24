create table if not exists public.room_chat_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms on delete cascade,
  sender uuid not null references public.profiles on delete cascade,
  message text not null check (char_length(message) between 1 and 240),
  posted_at timestamptz not null default now()
);
create index if not exists room_chat_recent on public.room_chat_messages(room_id,id desc);
create index if not exists room_chat_expiry on public.room_chat_messages(posted_at);
alter table public.room_chat_messages enable row level security;
revoke all on public.room_chat_messages from public,anon,authenticated;

create or replace function public.room_chat(p_actor uuid,p_code text,p_message text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where room_code=p_code and status='playing' and expires_at>now()
    for share;
  if not found or not exists(select 1 from public.room_players where room_id=r.id and user_id=p_actor and membership_status='active')
    then return '{"code":"ACCESS_DENIED"}'; end if;
  if p_message is not null then
    p_message := btrim(p_message);
    if char_length(p_message) not between 1 and 240 then return '{"code":"INVALID_INPUT"}'; end if;
    if not public.room_rate(p_actor,'chat',20) then return '{"code":"RATE_LIMITED"}'; end if;
    insert into public.room_chat_messages(room_id,sender,message) values(r.id,p_actor,p_message);
    delete from public.room_chat_messages where id in (
      select id from public.room_chat_messages where posted_at<now()-interval '1 hour'
      order by posted_at limit 100 for update skip locked
    );
  end if;
  return jsonb_build_object('code','OK','messages',coalesce((
    select jsonb_agg(jsonb_build_object('id',m.id::text,'username',p.username,'text',m.message) order by m.id)
    from (select * from public.room_chat_messages where room_id=r.id and posted_at>=now()-interval '1 hour'
      order by id desc limit 40) m
    join public.profiles p on p.id=m.sender
  ),'[]'::jsonb));
end $$;
revoke all on function public.room_chat(uuid,text,text) from public,anon,authenticated;
grant execute on function public.room_chat(uuid,text,text) to service_role;
