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

