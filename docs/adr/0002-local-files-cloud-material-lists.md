# ADR-0002: Designs in local files; only material lists in the cloud

- Status: Accepted
- Date: 2026-11-29

## Context
The user wants designs saved as files on the local system, plus mobile access to material lists for shopping.
Full cloud sync of designs adds conflict resolution, storage cost, and privacy concerns, and the user did not ask for it.

## Decision
- The design source of truth is a single `.hcad` file on disk (see `design/file-format.md`).
- The user explicitly **publishes** a material list (for a chosen scope) to Supabase. What gets published is a
  denormalized **snapshot** of purchase lines, not design data.
- The `.hcad` file records which remote lists it has published (`sync.publishedLists`), so later re-publishing
  updates the same remote list and merges purchase state.
- Mobile reads and writes only the list tables (check-offs, notes, ad-hoc items).

## Consequences
- No design conflict resolution is needed. Multi-device design editing is "copy the file" (Dropbox, iCloud, and Git all work).
- Mobile cannot edit designs. That is acceptable by requirement.
- Re-publishing must merge by a stable line key (see `design/cloud-sync-and-mobile.md` §4).
- We could add optional cloud backup of `.hcad` files to Supabase Storage later without changing this model.
