# Supabase

Holds **only** published material lists and purchase state (ADR-0002). Design: `docs/design/cloud-sync-and-mobile.md`.

## Layout
```
supabase/
  migrations/20261129000000_material_lists.sql   tables, RLS, RPCs (publish/accept invite)
  tests/material_lists_scenarios.sql             scenario assertions (rolled back)
```
`supabase/config.toml` is created by `supabase init` in task P8-01. Commit it, but keep secrets out of it.

## Local development
```bash
supabase init            # once (P8-01); keep generated config.toml
supabase start           # local stack (Docker)
supabase db reset        # applies migrations
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/material_lists_scenarios.sql
supabase gen types typescript --local > packages/sync/src/database.types.ts
```

## Deploying to the hosted project
```bash
supabase link --project-ref <ref>
supabase db push
```
CI does this on merges to `main` that touch `supabase/migrations/**` (task P8-08), using the `SUPABASE_ACCESS_TOKEN`,
`SUPABASE_DB_PASSWORD`, and `SUPABASE_PROJECT_REF` secrets.

## Dashboard settings (manual, one-time)
- Auth → Providers → Email: enable, with **Email OTP** (the template must include `{{ .Token }}`).
- Auth → URL Configuration: Site URL = the mobile PWA URL (Render). Add it to the redirect URLs.
- Optional: the Google provider, for mobile sign-in.

## Rules
- Never edit an applied migration. Add a new one.
- Every table gets RLS enabled in the same migration that creates it.
- Update the scenario tests for every policy change.
