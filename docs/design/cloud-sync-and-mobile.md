# Cloud sync (material lists) and the mobile app

**Scope (ADR-0002):** only *published material lists* and their purchase state go to the cloud. Designs stay in local `.hcad` files.

## 1. Components
| Component | Tech | Notes |
|---|---|---|
| Supabase Auth | Email OTP (6-digit code), optional Google OAuth on mobile | OTP avoids deep-link redirects into the desktop app |
| Supabase Postgres | Tables + RLS + RPCs in `supabase/migrations/` | The schema is fully specified in the migration SQL |
| `packages/sync` | supabase-js wrapper, typed via `supabase gen types typescript` | Shared by desktop and mobile |
| Mobile PWA | `apps/mobile` (React + Vite + vite-plugin-pwa) | Render static site (`render.yaml`) |

## 2. Data model (summary of the migration)
- `cloud_projects`: one per local project (`owner_id`, `local_project_id` = `ProjectDocument.id`). Unique per owner.
- `material_lists`: a published list with `revision`, `scope_description`, totals, and status (`active|completed|archived`).
- `material_list_items`: lines keyed by `(list_id, line_key)`, with `origin = desktop|mobile`, `quantity` from the desktop, and
  `purchased_qty`, `user_notes` from mobile. `removed_in_revision` soft-removes lines that disappeared on a republish.
- `list_members` (`editor|viewer`) and `list_invites` (share-link tokens, 14-day expiry).
- **RPCs:**
  - `publish_material_list(local_project_id, project_name, list_id|null, list jsonb, lines jsonb) → (out_list_id, out_revision)`: atomic create-or-republish with merge.
  - `accept_list_invite(token) → list_id`.
  - `list_role(list_id) → 'owner'|'editor'|'viewer'|null` (helper used by RLS).
- **Access rules:** the owner has full control. An editor can update `purchased_qty`/`purchased_at`/`purchased_by`/`user_notes` on desktop lines
  (enforced by trigger `guard_item_update`), and can add, edit, or delete `origin = mobile` lines. A viewer has read only. Everyone else has no access.
- Scenario tests: `supabase/tests/material_lists_scenarios.sql` (RLS isolation, editor guard, merge semantics, invites).

## 3. Desktop publish flow
1. The user opens **Material List** → picks a scope → **Publish to phone…**
2. If not signed in: an email OTP dialog (`signInWithOtp({ email, options: { shouldCreateUser: true } })`, then `verifyOtp({ type: 'email' })`).
   The session is persisted in the OS keychain via Tauri `plugin-store` (encrypted) or `plugin-stronghold`.
3. Compute the `MaterialList` (bom worker) and map it to `p_list` / `p_lines` (camelCase keys, exactly the `MaterialLine` fields).
4. Call `publish_material_list`, passing `list_id` from `document.sync.publishedLists[scopeId]` if this scope was published before.
5. Store `{ scopeId, remoteListId, revision, publishedAt }` in `document.sync.publishedLists` (marks the document dirty, so the user saves).
6. Show a QR code or link to `https://<mobile-host>/lists/<id>`, plus a "Share…" button that creates a `list_invites` row and shows its link
   `https://<mobile-host>/invite/<token>`.

**Offline desktop:** the publish button is disabled with a tooltip. Nothing else depends on the network.

## 4. Merge semantics on republish (implemented in SQL)
| Case | Result |
|---|---|
| line in both | desktop fields updated; `purchased_qty`, `user_notes` kept; `removed_in_revision` cleared |
| new line | inserted |
| line no longer present | `removed_in_revision = new revision` (mobile shows it struck-through under "Removed from plan," with a "bought N" note if purchased) |
| mobile-origin line | never touched |

Derived status per line (computed on the client): `todo` (purchased = 0), `partial` (0 < purchased < qty), `done` (purchased ≥ qty),
`extra` (purchased > qty after a quantity drop), `removed`.
Mobile-origin `line_key`s must be prefixed `mobile:` (e.g. `mobile:<ulid>`) so they can never collide with desktop keys.

## 5. Optional pull-back to desktop
Desktop can show the purchase status from the cloud in its material list panel (read-only "bought 10/16" badges) using a
`select` on the items of the published list. No writes to design data.

## 6. Mobile PWA

### Screens
1. **Sign in:** email → 6-digit code. Optional Google.
2. **Lists:** cards grouped by project. Each shows its name, scope description, progress (done/total lines), total cost, and last revision date.
   Filter: active / completed / archived.
3. **List detail:**
   - Group by Category (default) or Department. Collapsible sections. A sticky progress bar.
   - Row: big checkbox (tap = set `purchased_qty = quantity`, tap again = 0), name, variant (`12 ft`), quantity + unit, price.
     Long-press or tap the qty for a stepper to record partial purchases. Swipe for notes.
   - Toggle: "Hide purchased." Search. "Removed from plan" section at the bottom.
   - Add item (mobile origin): name, qty, unit, category.
   - Share (owner): create an invite link and copy/share it via `navigator.share`.
4. **Invite accept:** `/invite/:token` → sign in if needed → `accept_list_invite` → redirect to the list.

### Offline
- Workbox precaches the app shell. TanStack Query persists to IndexedDB (lists + items).
- Writes go to a **mutation queue** (IndexedDB) and replay in order when online. Conflicts on `purchased_qty` resolve last-write-wins.
  That is acceptable because the only concurrent editors are a couple of shoppers.
- Optional Supabase Realtime subscription on `material_list_items` (filtered by `list_id`) for live check-off between two phones.

### UX constraints
Touch targets ≥ 44 px, works one-handed, readable in sunlight (high contrast), no horizontal scroll, and a usable layout on a 360 px-wide screen.

## 7. Environment and config
| Var | Used by | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | desktop, mobile | public |
| `VITE_SUPABASE_ANON_KEY` | desktop, mobile | public (RLS is the boundary) |
| `VITE_MOBILE_BASE_URL` | desktop | builds share/QR links, e.g. `https://homecad-lists.onrender.com` |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF` | CI only (migrations) | GitHub Actions secrets, never in the repo |

Supabase dashboard settings: enable Email OTP (set the email template to include `{{ .Token }}`), set the Site URL to the mobile base URL,
and add the mobile URL to the redirect allow-list (for Google OAuth).

## 8. Render
`render.yaml` defines a static site `homecad-lists`: build `pnpm install --frozen-lockfile && pnpm --filter @homecad/mobile build`,
publish `apps/mobile/dist`, an SPA rewrite `/* → /index.html`, long cache headers for `/assets/*`, and `no-cache` for `index.html`
and `sw.js`. Env vars `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are declared with `sync: false` (entered in the Render dashboard). Preview environments for PRs are optional.

## As built (Phase 8, batch 1)
- Personal use: sign-in is an emailed six-digit code only. No Google, no sharing; the invite tables exist but nothing uses them (P8-06 skipped).
- `packages/sync`: `createCloud`, `requestCode`/`verifyCode`/`signOut`, `publishMaterialList` (calls `publish_material_list`, passing `p_list_id: null` for a first publish), `fetchPurchaseStatus`.
- `apps/mobile`: hash routes (`#/`, `#/lists/:id`); screens SignIn, Lists, ListDetail. A tick or ± updates the screen at once and reverts if the server refuses. Items added on the phone use `line_key` `mobile:<uuid>` and survive a republish from the desktop.
- Tests: `model.test.ts` (grouping, progress, partial quantities); Playwright on a Pixel 7 profile against `supabase start`, reading the code from the local mail catcher.
- Still to do: offline queue (P8-05), desktop sign-in and Publish dialog (P8-07), hosted deploy (P8-08).

### Desktop publishing (as built)
- The hosted project sends Supabase's default sign-in email (free tier cannot change templates), which has a link and no code. The phone signs in from the link. The desktop cannot use it, so the desktop signs in with email and password; the password is set once in the phone app ("Computer sign-in password").
- Material List panel → **Send to phone** opens a dialog: sign in, name the list, publish. The `sync.published` command stores `{remoteListId, revision, publishedAt}` under `document.sync.publishedLists[scope id]`, so the next publish updates the same list and keeps what was ticked off.
- The desktop build needs `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and (optional) `VITE_MOBILE_URL` at build time; without them the dialog says so.
- Session storage is the webview's local storage (not yet the OS keychain).

### Offline (as built)
- The service worker precaches the app. Lists and items are saved in the phone's local storage each time they load.
- A change (tick, quantity, note, new item) shows at once. With a connection it is sent; without one it joins a queue saved on the phone (`outbox.ts`, `sync-queue.ts`). Of several changes to one item only the last is kept; a change to an item added offline is folded into that add.
- On reconnect the queue is sent in order. A lost connection stops the run and keeps the rest; a change the server refuses is dropped so it cannot block the others.
- A banner says when the phone is offline or sending. Signing out clears the saved data.
- Not built: replacing the phone's value with a newer one from the desktop while changes are waiting (the phone's last change wins).
