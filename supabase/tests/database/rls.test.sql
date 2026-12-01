-- pgTAP: row-level security is on for every table, the policies are all there, and removing one fails the run.
begin;
select plan(14);

select ok((select relrowsecurity from pg_class where oid = 'public.cloud_projects'::regclass), 'cloud_projects has row-level security');
select ok((select relrowsecurity from pg_class where oid = 'public.material_lists'::regclass), 'material_lists has row-level security');
select ok((select relrowsecurity from pg_class where oid = 'public.material_list_items'::regclass), 'material_list_items has row-level security');
select ok((select relrowsecurity from pg_class where oid = 'public.list_members'::regclass), 'list_members has row-level security');
select ok((select relrowsecurity from pg_class where oid = 'public.list_invites'::regclass), 'list_invites has row-level security');

-- every table has at least one policy: a table with RLS on and no policy would be locked, one with a policy dropped silently changes who can read
select is(
  (select count(*)::int from pg_tables t where t.schemaname = 'public'
     and t.tablename in ('cloud_projects', 'material_lists', 'material_list_items', 'list_members', 'list_invites')
     and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename)),
  0, 'every table has a policy');
-- the exact number of policies on each table: dropping or adding one makes this fail, so the change is looked at
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'cloud_projects'), 1, 'cloud_projects policies');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'list_invites'), 1, 'list_invites policies');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'list_members'), 3, 'list_members policies');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'material_list_items'), 4, 'material_list_items policies');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'material_lists'), 4, 'material_lists policies');
select has_function('public', 'publish_material_list', 'the publish RPC exists');

-- signed-in users can reach every table (the policies decide which rows); not-signed-in visitors can reach none
select is(
  (select count(*)::int from unnest(array['cloud_projects', 'material_lists', 'material_list_items', 'list_members', 'list_invites']) t
     where not (has_table_privilege('authenticated', 'public.' || t, 'select')
       and has_table_privilege('authenticated', 'public.' || t, 'insert')
       and has_table_privilege('authenticated', 'public.' || t, 'update')
       and has_table_privilege('authenticated', 'public.' || t, 'delete'))),
  0, 'signed-in users have table privileges');
select is(
  (select count(*)::int from unnest(array['cloud_projects', 'material_lists', 'material_list_items', 'list_members', 'list_invites']) t
     where has_table_privilege('anon', 'public.' || t, 'select')),
  0, 'anon has none');

select * from finish();
rollback;
