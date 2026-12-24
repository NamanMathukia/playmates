alter table public.profiles drop constraint profiles_recovery_hash_check;
alter table public.profiles add constraint profiles_recovery_hash_check
  check (recovery_hash ~ '^([a-f0-9]{64}|scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64})$');

create function public.player_change_password(p_token text,p_expected text,p_password text)
returns boolean language plpgsql set search_path='' as $$
declare actor uuid;
begin
  if p_password is null or p_password !~ '^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$' then return false; end if;
  select player_id into actor from public.player_sessions where token_hash=p_token and expires_at>now();
  if not found then return false; end if;
  perform 1 from public.profiles where id=actor and recovery_hash is not distinct from p_expected for update;
  if not found or not exists(select 1 from public.player_sessions where token_hash=p_token and expires_at>now())
    then return false; end if;
  update public.profiles set recovery_hash=p_password where id=actor;
  delete from public.player_sessions where player_id=actor and token_hash<>p_token;
  return true;
end $$;
revoke all on function public.player_change_password(text,text,text) from public,anon,authenticated;
grant execute on function public.player_change_password(text,text,text) to service_role;
