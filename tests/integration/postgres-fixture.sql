-- Standalone PostgreSQL smoke tests only. Supabase provides these schemas in deployments.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
create schema realtime;
create table realtime.messages(extension text);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
create function realtime.send(payload jsonb,event text,topic text,private boolean)
returns void language plpgsql as $$ begin end $$;

