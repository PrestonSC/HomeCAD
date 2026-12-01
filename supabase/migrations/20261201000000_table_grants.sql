-- Table privileges for signed-in users.
--
-- The first migration turned row-level security on and wrote the policies, but never granted the `authenticated` role any privilege on
-- the tables. A local Supabase grants them by default; a hosted project can be set not to expose new tables to the API, and then
-- every call fails with "permission denied for table cloud_projects". Say it explicitly: the grants let a signed-in user reach the
-- tables, and the policies decide which rows. `anon` (not signed in) gets nothing.
grant usage on schema public to authenticated;

grant select, insert, update, delete on public.cloud_projects      to authenticated;
grant select, insert, update, delete on public.material_lists      to authenticated;
grant select, insert, update, delete on public.material_list_items to authenticated;
grant select, insert, update, delete on public.list_members        to authenticated;
grant select, insert, update, delete on public.list_invites        to authenticated;

revoke all on public.cloud_projects      from anon;
revoke all on public.material_lists      from anon;
revoke all on public.material_list_items from anon;
revoke all on public.list_members        from anon;
revoke all on public.list_invites        from anon;
