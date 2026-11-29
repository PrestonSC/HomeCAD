-- Minimal stand-in for Supabase's auth schema/roles so migrations and scenario tests run on plain Postgres (CI).
-- Not used against a real Supabase stack (`supabase start` provides all of this).
create role anon nologin;
create role authenticated nologin;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
