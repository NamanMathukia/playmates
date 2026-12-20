-- Preserve challenger-only tokens during seat replacement and permit bot selection.
create or replace function public.bluff_transfer_controller(p_session uuid,p_seat int,p_old uuid,p_new uuid,p_human boolean)
returns void language plpgsql set search_path='' as $$
declare v int; authoritative jsonb; private_view jsonb;
begin
  update public.game_sessions set state_version=state_version+1 where id=p_session returning state_version into v;
  update public.game_server_states set
    state=jsonb_set(
      jsonb_set(jsonb_set(state,array['controllers',p_seat::text],to_jsonb(p_new)),
        array['credit',p_seat::text],'null'::jsonb),
      '{votes}',(state->'votes')-p_old::text),
    version=v where session_id=p_session returning state into authoritative;
  if authoritative ? 'payments' then
    update public.game_server_states set state=jsonb_set(state,array['payments',p_seat::text],'null'::jsonb)
      where session_id=p_session;
  end if;
  update public.game_public_states set
    state=jsonb_set(jsonb_set(state,'{votes}',(state->'votes')-p_old::text),
      '{active}',case when state->>'active'=p_old::text then to_jsonb(p_new) else state->'active' end),
    version=v where session_id=p_session;
  delete from public.game_private_states where session_id=p_session and user_id=p_old;
  update public.game_private_states set version=v where session_id=p_session;
  if p_human then
    if authoritative ? 'payments' then
      private_view := jsonb_build_object('id',p_new,'seat',p_seat,
        'hiddenCount',jsonb_array_length(authoritative->'hidden'->p_seat),
        'playedCount',jsonb_array_length(authoritative->'played'->p_seat),'payment',null);
    else
      private_view := jsonb_build_object('id',p_new,'seat',p_seat,'hand',
        case when (authoritative->'ranking') @> jsonb_build_array(p_seat)
          then '[]'::jsonb else authoritative->'hands'->p_seat end,
        'challengeTokens',case when authoritative->>'phase'='challenge_select'
          and (authoritative->'challenge'->>'challenger')::int=p_seat
          then (select coalesce(jsonb_agg(option->'token' order by ordinality),'[]'::jsonb)
            from jsonb_array_elements(authoritative->'challenge'->'options') with ordinality item(option,ordinality))
          else '[]'::jsonb end);
    end if;
    insert into public.game_private_states(session_id,user_id,state,version)
      values(p_session,p_new,private_view,v);
  end if;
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
    or not exists(select 1 from public.games where id=r.game_id and slug in ('do-teen-panch','satti-atthi','mendikot','bluff','mangoose'))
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
