# Supabase

Holds **only** published material lists and purchase state (ADR-0002). Design: `docs/design/cloud-sync-and-mobile.md`.

## Layout
```
supabase/
  migrations/20261129000000_material_lists.sql   tables, RLS, RPCs (publish/accept invite)
  tests/material_lists_scenarios.sql             scenario assertions (rolled back)
  tests/database/rls.test.sql                    pgTAP: RLS on, policies present
  templates/*.html                               sign-in emails: show the six-digit code
  config.jsonc                                   local stack settings (no secrets)
```

## Local development
```bash
supabase start           # local stack (Docker; in a bare container run `dockerd &` first)
supabase db reset        # applies migrations
supabase test db supabase/tests/database   # pgTAP
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/material_lists_scenarios.sql
supabase gen types typescript --local > packages/sync/src/database.types.ts
```

## Deploying to the hosted project
```bash
supabase link --project-ref <ref>
supabase db push --remote
```
CI does this on merges to `main` that touch `supabase/migrations/**` (task P8-08), using the `SUPABASE_ACCESS_TOKEN`,
`SUPABASE_DB_PASSWORD`, and `SUPABASE_PROJECT_ID` secrets.

## Mobile e2e
`apps/mobile` Playwright tests run against `supabase start` (mailpit at :54324 supplies the code): `E2E_SUPABASE_ANON_KEY=<anon key> pnpm --filter @homecad/mobile e2e`.

## Dashboard settings (manual, one-time)
- Auth → Providers → Email: enable.
- Email templates cannot be changed on the free tier with Supabase's built-in sender, so the hosted project sends its default sign-in email: the app works from the link in it. If you add a custom SMTP provider later, paste `templates/magic_link.html` and `templates/confirmation.html` (Authentication → Emails) to also show the six-digit code. The local stack already uses them.
- The built-in sender only mails addresses on your Supabase team and allows only a few emails an hour.
- Auth → URL Configuration: Site URL = the mobile PWA URL (Render). Add it to the redirect URLs.
- Sign-in is email code only (personal use: no Google, no sharing).

## Rules
- Never edit an applied migration. Add a new one.
- Every table gets RLS enabled in the same migration that creates it.
- Update the scenario tests for every policy change.
