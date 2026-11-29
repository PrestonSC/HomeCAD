-- Scenario tests for the material-list schema, RLS, and RPCs.
-- Run against a local Supabase stack:  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/material_lists_scenarios.sql
-- Everything runs in one transaction and is rolled back. Any failed assertion raises and aborts.
-- (P8-02 converts this into pgTAP tests for `supabase test db`.)

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'partner@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'stranger@test.local')
on conflict (id) do nothing;

create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated;

-- ── Owner publishes a list ──────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';

insert into ctx
select 'list_id', out_list_id::text
from public.publish_material_list(
  '01JDXYZPROJECT0000000000AA', 'Back deck',
  null,
  '{"name":"Deck - New Phase 1","scopeDescription":"New Phase 1 · Composite","currency":"USD","total":1234.5,"generatedAt":"2026-11-29T12:00:00Z"}',
  '[{"lineKey":"pt-lumber.2x8|12ft","name":"2x8 PT","variantLabel":"12 ft","category":"pt-lumber","quantity":14,"purchaseUnit":"piece"},
    {"lineKey":"fastener.screw.deck.2_5in|box-5lb","name":"Deck screws","category":"fastener","quantity":2,"purchaseUnit":"box"},
    {"lineKey":"hardware.hanger.2x8|each","name":"2x8 hanger","category":"hardware","quantity":28,"purchaseUnit":"each"}]'
);

do $$
declare v_list uuid := (select v::uuid from ctx where k = 'list_id');
begin
  assert (select count(*) from public.material_list_items where list_id = v_list) = 3, 'owner sees 3 items';
  assert (select revision from public.material_lists where id = v_list) = 1, 'revision 1';
end $$;

-- Owner buys some lumber and creates an invite
update public.material_list_items set purchased_qty = 10
where line_key = 'pt-lumber.2x8|12ft' and list_id = (select v::uuid from ctx where k = 'list_id');

insert into public.list_invites (list_id, role)
values ((select v::uuid from ctx where k = 'list_id'), 'editor');
insert into ctx select 'token', token::text from public.list_invites limit 1;

-- ── Stranger sees nothing and cannot write ─────────────────────────────────
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$
declare v_list uuid := (select v::uuid from ctx where k = 'list_id'); n int;
begin
  assert (select count(*) from public.material_lists) = 0, 'stranger sees no lists';
  assert (select count(*) from public.material_list_items) = 0, 'stranger sees no items';
  assert (select count(*) from public.list_invites) = 0, 'stranger sees no invites';
  update public.material_list_items set purchased_qty = 99 where list_id = v_list;
  get diagnostics n = row_count;
  assert n = 0, 'stranger cannot update items';
  begin
    perform public.publish_material_list('01JDXYZPROJECT0000000000AA', 'hijack', v_list, '{}', '[]');
    raise exception 'stranger republish should fail';
  exception when others then
    if sqlerrm = 'stranger republish should fail' then raise; end if;
  end;
end $$;

-- ── Partner accepts invite and acts as editor ──────────────────────────────
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.accept_list_invite((select v::uuid from ctx where k = 'token'));

do $$
declare v_list uuid := (select v::uuid from ctx where k = 'list_id');
begin
  assert (select count(*) from public.material_list_items where list_id = v_list) = 3, 'partner sees items';

  -- editor can check off and add notes
  update public.material_list_items set purchased_qty = 2, user_notes = 'got at HD'
  where list_id = v_list and line_key = 'fastener.screw.deck.2_5in|box-5lb';

  -- editor can add a mobile ad-hoc item
  insert into public.material_list_items (list_id, line_key, origin, name, quantity)
  values (v_list, 'mobile:01JDADHOC', 'mobile', 'Shop vac bags', 1);

  -- editor cannot change quantities on desktop lines
  begin
    update public.material_list_items set quantity = 1
    where list_id = v_list and line_key = 'pt-lumber.2x8|12ft';
    raise exception 'editor quantity change should fail';
  exception when others then
    if sqlerrm = 'editor quantity change should fail' then raise; end if;
  end;

  -- editor cannot insert desktop-origin lines
  begin
    insert into public.material_list_items (list_id, line_key, origin, name) values (v_list, 'x', 'desktop', 'x');
    raise exception 'editor desktop insert should fail';
  exception when others then
    if sqlerrm = 'editor desktop insert should fail' then raise; end if;
  end;
end $$;

-- ── Owner republishes: qty changes, one line removed, one added ────────────
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select * from public.publish_material_list(
  '01JDXYZPROJECT0000000000AA', 'Back deck',
  (select v::uuid from ctx where k = 'list_id'),
  '{"name":"Deck - New Phase 1","total":1400}',
  '[{"lineKey":"pt-lumber.2x8|12ft","name":"2x8 PT","category":"pt-lumber","quantity":16,"purchaseUnit":"piece"},
    {"lineKey":"fastener.screw.deck.2_5in|box-5lb","name":"Deck screws","category":"fastener","quantity":3,"purchaseUnit":"box"},
    {"lineKey":"pt-lumber.6x6|10ft","name":"6x6 PT","category":"pt-lumber","quantity":6,"purchaseUnit":"piece"}]'
);

do $$
declare v_list uuid := (select v::uuid from ctx where k = 'list_id');
begin
  assert (select revision from public.material_lists where id = v_list) = 2, 'revision 2';
  assert (select quantity from public.material_list_items where list_id = v_list and line_key = 'pt-lumber.2x8|12ft') = 16, 'qty updated';
  assert (select purchased_qty from public.material_list_items where list_id = v_list and line_key = 'pt-lumber.2x8|12ft') = 10, 'purchase state kept';
  assert (select user_notes from public.material_list_items where list_id = v_list and line_key = 'fastener.screw.deck.2_5in|box-5lb') = 'got at HD', 'mobile notes kept';
  assert (select removed_in_revision from public.material_list_items where list_id = v_list and line_key = 'hardware.hanger.2x8|each') = 2, 'removed line flagged';
  assert (select removed_in_revision from public.material_list_items where list_id = v_list and line_key = 'mobile:01JDADHOC') is null, 'mobile item untouched';
  assert exists (select 1 from public.material_list_items where list_id = v_list and line_key = 'pt-lumber.6x6|10ft'), 'new line inserted';
end $$;

-- Re-adding a removed line clears the flag
select * from public.publish_material_list(
  '01JDXYZPROJECT0000000000AA', 'Back deck',
  (select v::uuid from ctx where k = 'list_id'),
  '{}',
  '[{"lineKey":"hardware.hanger.2x8|each","name":"2x8 hanger","quantity":30}]'
);
do $$
declare v_list uuid := (select v::uuid from ctx where k = 'list_id');
begin
  assert (select removed_in_revision from public.material_list_items where list_id = v_list and line_key = 'hardware.hanger.2x8|each') is null, 're-added line unflagged';
  assert (select removed_in_revision from public.material_list_items where list_id = v_list and line_key = 'pt-lumber.6x6|10ft') = 3, 'line dropped in rev 3';
end $$;

reset role;
select 'ALL SCENARIOS PASSED' as result;
rollback;
