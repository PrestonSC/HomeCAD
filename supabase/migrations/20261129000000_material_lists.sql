-- HomeCAD: material list sync (see docs/design/cloud-sync-and-mobile.md)
-- Design data never lives here (ADR-0002). Only published material-list snapshots and purchase state.

-- ─────────────────────────────────────────────────────────────────────────────
-- Utility: updated_at trigger
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Tables
-- ─────────────────────────────────────────────────────────────────────────────

-- One row per local .hcad project that has published at least one list.
create table public.cloud_projects (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_project_id  text not null,                      -- ProjectDocument.id (ULID)
  name              text not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (owner_id, local_project_id)
);

create table public.material_lists (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references public.cloud_projects (id) on delete cascade,
  owner_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name                 text not null,
  scope_description    text,                           -- "New Phase 1 · Deck: Composite 16x12"
  scope                jsonb not null default '{}'::jsonb,
  currency             text not null default 'USD',
  total                numeric(12, 2),
  subtotals            jsonb not null default '{}'::jsonb,
  revision             integer not null default 1,     -- increments on each publish
  source_generated_at  timestamptz,
  status               text not null default 'active' check (status in ('active', 'completed', 'archived')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index material_lists_project_idx on public.material_lists (project_id);
create index material_lists_owner_idx on public.material_lists (owner_id);

create table public.material_list_items (
  id                   uuid primary key default gen_random_uuid(),
  list_id              uuid not null references public.material_lists (id) on delete cascade,
  line_key             text not null,                  -- MaterialLine.lineKey; merge key on republish
  origin               text not null default 'desktop' check (origin in ('desktop', 'mobile')),
  catalog_item_id      text,
  variant_id           text,
  name                 text not null,
  variant_label        text,
  category             text,
  department           text,
  quantity             numeric(12, 3) not null default 0,
  net_quantity         numeric(12, 3),
  purchase_unit        text,
  unit_price           numeric(12, 2),
  ext_price            numeric(12, 2),
  usage                jsonb not null default '[]'::jsonb,
  notes                text,                           -- from desktop (overwritten on publish)
  user_notes           text,                           -- from mobile (never overwritten by publish)
  sort_order           integer not null default 0,
  purchased_qty        numeric(12, 3) not null default 0 check (purchased_qty >= 0),
  purchased_at         timestamptz,
  purchased_by         uuid references auth.users (id) on delete set null,
  removed_in_revision  integer,                        -- set when a republish no longer contains this line
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (list_id, line_key)
);
create index material_list_items_list_idx on public.material_list_items (list_id);

create table public.list_members (
  list_id     uuid not null references public.material_lists (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('editor', 'viewer')),
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index list_members_user_idx on public.list_members (user_id);

-- Share-by-link invites: the token is the secret. No email service required.
create table public.list_invites (
  id           uuid primary key default gen_random_uuid(),
  list_id      uuid not null references public.material_lists (id) on delete cascade,
  role         text not null default 'editor' check (role in ('editor', 'viewer')),
  token        uuid not null unique default gen_random_uuid(),
  created_by   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expires_at   timestamptz not null default (now() + interval '14 days'),
  accepted_at  timestamptz,
  accepted_by  uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now()
);

create trigger cloud_projects_updated_at before update on public.cloud_projects
  for each row execute function public.set_updated_at();
create trigger material_lists_updated_at before update on public.material_lists
  for each row execute function public.set_updated_at();
create trigger material_list_items_updated_at before update on public.material_list_items
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- Access helper (security definer avoids RLS recursion between lists and members)
-- Returns 'owner' | 'editor' | 'viewer' | null for the current user.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.list_role(p_list_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.material_lists l where l.id = p_list_id and l.owner_id = auth.uid()) then 'owner'
    else (select m.role from public.list_members m where m.list_id = p_list_id and m.user_id = auth.uid())
  end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.cloud_projects      enable row level security;
alter table public.material_lists      enable row level security;
alter table public.material_list_items enable row level security;
alter table public.list_members        enable row level security;
alter table public.list_invites        enable row level security;

-- cloud_projects: owner only
create policy cloud_projects_owner_all on public.cloud_projects
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- material_lists
-- Note: the direct owner check is required — INSERT ... RETURNING evaluates this policy against the new row,
-- which list_role() cannot yet see in its snapshot.
create policy material_lists_select on public.material_lists
  for select to authenticated
  using (owner_id = auth.uid() or public.list_role(id) is not null);
create policy material_lists_insert on public.material_lists
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.cloud_projects p where p.id = project_id and p.owner_id = auth.uid())
  );
create policy material_lists_update on public.material_lists
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
create policy material_lists_delete on public.material_lists
  for delete to authenticated
  using (owner_id = auth.uid());

-- material_list_items
create policy items_select on public.material_list_items
  for select to authenticated
  using (public.list_role(list_id) is not null);
create policy items_insert on public.material_list_items
  for insert to authenticated
  with check (
    public.list_role(list_id) = 'owner'
    or (public.list_role(list_id) = 'editor' and origin = 'mobile')
  );
create policy items_update on public.material_list_items
  for update to authenticated
  using (public.list_role(list_id) in ('owner', 'editor'))
  with check (public.list_role(list_id) in ('owner', 'editor'));
create policy items_delete on public.material_list_items
  for delete to authenticated
  using (
    public.list_role(list_id) = 'owner'
    or (public.list_role(list_id) = 'editor' and origin = 'mobile')
  );

-- Editors may only change purchase state and their own notes on desktop-origin lines.
create or replace function public.guard_item_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.list_role(old.list_id) = 'editor' and old.origin = 'desktop' then
    if (new.list_id, new.line_key, new.origin, new.catalog_item_id, new.variant_id, new.name, new.variant_label,
        new.category, new.department, new.quantity, new.net_quantity, new.purchase_unit, new.unit_price,
        new.ext_price, new.usage, new.notes, new.sort_order, new.removed_in_revision)
       is distinct from
       (old.list_id, old.line_key, old.origin, old.catalog_item_id, old.variant_id, old.name, old.variant_label,
        old.category, old.department, old.quantity, old.net_quantity, old.purchase_unit, old.unit_price,
        old.ext_price, old.usage, old.notes, old.sort_order, old.removed_in_revision) then
      raise exception 'editors may only update purchased_qty, purchased_at, purchased_by and user_notes';
    end if;
  end if;
  return new;
end;
$$;
create trigger material_list_items_guard before update on public.material_list_items
  for each row execute function public.guard_item_update();

-- list_members: owner manages; members can see co-members and remove themselves
create policy members_select on public.list_members
  for select to authenticated
  using (public.list_role(list_id) is not null);
create policy members_owner_write on public.list_members
  for all to authenticated
  using (public.list_role(list_id) = 'owner')
  with check (public.list_role(list_id) = 'owner');
create policy members_leave on public.list_members
  for delete to authenticated
  using (user_id = auth.uid());

-- list_invites: owner only (acceptance goes through accept_list_invite)
create policy invites_owner_all on public.list_invites
  for all to authenticated
  using (public.list_role(list_id) = 'owner')
  with check (public.list_role(list_id) = 'owner' and created_by = auth.uid());

-- ─────────────────────────────────────────────────────────────────────────────
-- RPC: publish_material_list — atomic create-or-republish with purchase-state merge
--   p_list:  { name, scopeDescription, scope, currency, total, subtotals, generatedAt }
--   p_lines: MaterialLine[] (docs/design/material-lists-and-cutlists.md §3), camelCase keys
-- Merge rules (by line_key):
--   present in both  → desktop fields updated; purchased_qty / user_notes kept; removed_in_revision cleared
--   new              → inserted
--   missing now      → removed_in_revision = new revision (kept so purchased items are not lost)
--   origin = mobile  → never touched
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.publish_material_list(
  p_local_project_id text,
  p_project_name     text,
  p_list_id          uuid,
  p_list             jsonb,
  p_lines            jsonb
)
returns table (out_list_id uuid, out_revision integer)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_project_id uuid;
  v_list_id    uuid;
  v_rev        integer;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'p_lines must be a JSON array';
  end if;

  insert into public.cloud_projects as cp (owner_id, local_project_id, name)
  values (v_uid, p_local_project_id, p_project_name)
  on conflict (owner_id, local_project_id) do update set name = excluded.name
  returning cp.id into v_project_id;

  if p_list_id is null then
    insert into public.material_lists as ml
      (project_id, owner_id, name, scope_description, scope, currency, total, subtotals, source_generated_at)
    values (
      v_project_id, v_uid,
      coalesce(p_list ->> 'name', 'Material list'),
      p_list ->> 'scopeDescription',
      coalesce(p_list -> 'scope', '{}'::jsonb),
      coalesce(p_list ->> 'currency', 'USD'),
      (p_list ->> 'total')::numeric,
      coalesce(p_list -> 'subtotals', '{}'::jsonb),
      (p_list ->> 'generatedAt')::timestamptz
    )
    returning ml.id, ml.revision into v_list_id, v_rev;
  else
    update public.material_lists as ml set
      name                = coalesce(p_list ->> 'name', ml.name),
      scope_description   = p_list ->> 'scopeDescription',
      scope               = coalesce(p_list -> 'scope', ml.scope),
      currency            = coalesce(p_list ->> 'currency', ml.currency),
      total               = (p_list ->> 'total')::numeric,
      subtotals           = coalesce(p_list -> 'subtotals', ml.subtotals),
      source_generated_at = (p_list ->> 'generatedAt')::timestamptz,
      revision            = ml.revision + 1,
      status              = case when ml.status = 'archived' then 'archived' else 'active' end
    where ml.id = p_list_id and ml.owner_id = v_uid and ml.project_id = v_project_id
    returning ml.id, ml.revision into v_list_id, v_rev;

    if v_list_id is null then
      raise exception 'list % not found for this project/owner', p_list_id;
    end if;
  end if;

  insert into public.material_list_items as i (
    list_id, line_key, origin, catalog_item_id, variant_id, name, variant_label, category, department,
    quantity, net_quantity, purchase_unit, unit_price, ext_price, usage, notes, sort_order, removed_in_revision
  )
  select
    v_list_id,
    l ->> 'lineKey',
    'desktop',
    l ->> 'catalogItemId',
    l ->> 'variantId',
    coalesce(l ->> 'name', l ->> 'lineKey'),
    l ->> 'variantLabel',
    l ->> 'category',
    l ->> 'department',
    coalesce((l ->> 'quantity')::numeric, 0),
    (l ->> 'netQuantity')::numeric,
    l ->> 'purchaseUnit',
    (l ->> 'unitPrice')::numeric,
    (l ->> 'extPrice')::numeric,
    coalesce(l -> 'usage', '[]'::jsonb),
    l ->> 'notes',
    (t.ord - 1)::integer,
    null
  from jsonb_array_elements(p_lines) with ordinality as t(l, ord)
  where l ->> 'lineKey' is not null
  on conflict (list_id, line_key) do update set
    catalog_item_id     = excluded.catalog_item_id,
    variant_id          = excluded.variant_id,
    name                = excluded.name,
    variant_label       = excluded.variant_label,
    category            = excluded.category,
    department          = excluded.department,
    quantity            = excluded.quantity,
    net_quantity        = excluded.net_quantity,
    purchase_unit       = excluded.purchase_unit,
    unit_price          = excluded.unit_price,
    ext_price           = excluded.ext_price,
    usage               = excluded.usage,
    notes               = excluded.notes,
    sort_order          = excluded.sort_order,
    removed_in_revision = null
  where i.origin = 'desktop';

  update public.material_list_items as i
  set removed_in_revision = v_rev
  where i.list_id = v_list_id
    and i.origin = 'desktop'
    and i.removed_in_revision is null
    and not exists (
      select 1 from jsonb_array_elements(p_lines) as l
      where l ->> 'lineKey' = i.line_key
    );

  return query select v_list_id, v_rev;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- RPC: accept_list_invite — join a list via share link token
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.accept_list_invite(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.list_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into v_inv
  from public.list_invites
  where token = p_token and accepted_at is null and expires_at > now()
  for update;

  if not found then
    raise exception 'invalid or expired invite';
  end if;

  if not exists (select 1 from public.material_lists l where l.id = v_inv.list_id and l.owner_id = v_uid) then
    insert into public.list_members (list_id, user_id, role, invited_by)
    values (v_inv.list_id, v_uid, v_inv.role, v_inv.created_by)
    on conflict (list_id, user_id) do update set role = excluded.role;
  end if;

  update public.list_invites set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  return v_inv.list_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Grants
-- ─────────────────────────────────────────────────────────────────────────────
revoke all on function public.publish_material_list(text, text, uuid, jsonb, jsonb) from public, anon;
revoke all on function public.accept_list_invite(uuid) from public, anon;
revoke all on function public.list_role(uuid) from public, anon;
grant execute on function public.publish_material_list(text, text, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.accept_list_invite(uuid) to authenticated;
grant execute on function public.list_role(uuid) to authenticated;

-- Realtime: live check-off between devices (optional; harmless if unused)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.material_list_items;
  end if;
end;
$$;
