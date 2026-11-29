# ADR-0005: Supabase for list sync and auth; Render hosts the PWA

- Status: Accepted
- Date: 2026-11-29

## Context
The user already uses Supabase and Render. We need auth, a small relational store for material lists with per-user
access control, and static hosting for a mobile web app.

## Decision
- **Supabase:** Auth with email OTP (a 6-digit code, so the desktop needs no deep-link redirect) and optional Google OAuth for mobile.
  Postgres tables `material_lists`, `material_list_items`, `list_members`, with Row Level Security. The client uses only the anon key.
  The schema lives in `supabase/migrations/` and is applied with the Supabase CLI.
- **Render:** a Static Site serving `apps/mobile/dist`, defined in `render.yaml`. It gets SPA rewrites and cache headers.
- **No custom backend in v1.** If we later need server logic (email invites, retailer price lookup), prefer Supabase Edge
  Functions. Use a Render Web Service only if a long-running process is required.

## Consequences
- Supabase project URL and anon key are build-time env vars for both apps (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- RLS policies are the security boundary and must be covered by SQL tests (pgTAP or supabase-js integration tests against a local stack).
- If cloud is unconfigured (no env vars), the desktop app hides the publish features and works fully offline.
