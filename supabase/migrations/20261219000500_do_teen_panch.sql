insert into public.games (slug,name,description,category,artwork_key,min_players,max_players,availability,configuration_schema)
values ('do-teen-panch','Do Teen Panch','A classic Indian three-player card game where every trick counts. Choose your trump, outsmart your mates and turn every round into a strategic battle.','cards','panch',3,3,'available','{}')
on conflict (slug) do update set name=excluded.name,description=excluded.description,artwork_key=excluded.artwork_key,min_players=3,max_players=3,availability=excluded.availability;

create function public.room_react(p_actor uuid,p_code text,p_emoji text) returns jsonb
language plpgsql set search_path='' as $$
declare target uuid;
begin
  if p_emoji not in ('😂','😎','😮','👏','🔥','😭','🤔','🙌') then return '{"code":"INVALID_ACTION"}'; end if;
  select r.id into target from public.rooms r join public.room_players p on p.room_id=r.id
  where r.room_code=p_code and r.status='playing' and r.expires_at>now()
    and p.user_id=p_actor and p.membership_status='active' for update of r;
  if not found then return '{"code":"ACCESS_DENIED"}'; end if;
  if not public.room_rate(p_actor,'reaction',12) then return '{"code":"RATE_LIMITED"}'; end if;
  perform realtime.send(jsonb_build_object('player',p_actor,'emoji',p_emoji),'reaction','room:'||target,true);
  return '{"code":"OK"}';
end $$;
revoke all on function public.room_react(uuid,text,text) from public,anon,authenticated;
grant execute on function public.room_react(uuid,text,text) to service_role;

create function public.abandon_panch_on_departure() returns trigger
language plpgsql set search_path='' as $$
declare session uuid; version_after int; history jsonb;
begin
  select s.id,s.state_version+1,p.state->'history' into session,version_after,history
    from public.game_sessions s join public.games g on g.id=s.game_id
    join public.game_public_states p on p.session_id=s.id
    where s.room_id=new.room_id and s.status='active' and g.slug='do-teen-panch'
    and not exists (select 1 from public.game_results r where r.session_id=s.id);
  if not found then return new; end if;
  update public.game_sessions set state_version=version_after where id=session;
  update public.game_server_states set state=jsonb_set(state,'{phase}','"abandoned"'),version=version_after where session_id=session;
  update public.game_public_states set state=jsonb_set(state,'{phase}','"abandoned"'),version=version_after where session_id=session;
  delete from public.game_private_states where session_id=session;
  insert into public.game_results(session_id,result) values(session,jsonb_build_object('status','abandoned','winners','[]'::jsonb,'history',history));
  return new;
end $$;
revoke all on function public.abandon_panch_on_departure() from public,anon,authenticated;
grant execute on function public.abandon_panch_on_departure() to service_role;
create trigger panch_departure after update of membership_status on public.room_players
for each row when (old.membership_status='active' and new.membership_status<>'active')
execute function public.abandon_panch_on_departure();

