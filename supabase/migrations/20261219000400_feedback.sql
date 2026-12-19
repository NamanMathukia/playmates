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
