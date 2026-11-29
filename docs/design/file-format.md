# `.hcad` file format (v1)

## 1. Container
A `.hcad` file is a **ZIP** archive (deflate, written with fflate) containing:

```
manifest.json            required — format id, versions, app version, checksums
project.json             required — ProjectDocument (schemas/project.schema.json)
assets/                  optional — underlay images/PDFs/DXFs, custom textures, referenced by relative path
  <sha256>.<ext>
thumbnails/
  project.png            512×512 preview for recent-files / OS quicklook
cache/                   optional, safe to delete — speeds up opening
  derived.v1.bin         serialized resolved parts + mesh cache keyed by geometryHash (MessagePack)
  derived.v1.key         hash of project.json + catalog versions used to validate the cache
```

### manifest.json
```json
{
  "format": "homecad",
  "formatVersion": 1,
  "schemaVersion": 1,
  "appVersion": "0.1.0",
  "createdAt": "2026-11-29T12:00:00Z",
  "savedAt": "2026-11-29T12:34:56Z",
  "files": { "project.json": { "sha256": "…" } }
}
```

- `formatVersion` covers the container layout. `schemaVersion` covers `project.json`.
- On open: verify the checksums. A mismatch gives a warning ("file may be corrupt") but still attempts the load.

## 2. Versioning and migrations
- `schemaVersion` is an integer that increments on every persisted-shape change.
- `packages/file-format/src/migrations/NNNN-description.ts` exports `{ from: N, to: N+1, migrate(doc): doc }`.
  Migrations are pure, run sequentially, and come with fixtures in `packages/file-format/test/fixtures/vN/*.json`.
- **Assembly params** are versioned separately per type (`assembly.typeVersion`), with migrations living next to the generator
  (`packages/assemblies/src/<type>/migrations.ts`). That lets generators evolve without a global schema bump.
- Opening a file whose `schemaVersion` is newer than the app supports gives a read-only refusal: "This file was created with a newer HomeCAD (vX). Please update."
- Unknown fields under `meta` are preserved round-trip. Unknown fields elsewhere are stripped with a warning.

## 3. Saving
1. Serialize `project.json` with **stable key ordering** (sorted keys, 2-space indent), so files are git-diffable when unzipped,
   and `HOMECAD_DEBUG_PLAIN=1` can write an unzipped directory form `*.hcad.d/` for debugging.
2. Snapshot the referenced catalog items into `document.catalog.items` (see `materials-catalog.md` §6).
3. Write the zip to `<name>.hcad.tmp` in the same directory, fsync, rename the previous file to `<name>.hcad.bak`, then rename the tmp file to `<name>.hcad`.
4. Update the recent-files list (Tauri `plugin-store`).

## 4. Autosave and recovery
- Every 60 s (configurable) while dirty, write `<appData>/recovery/<projectId>.hcad` (same format, no cache folder).
- On a clean close, delete the recovery file. On launch, if recovery files exist that are newer than their originals, offer **Recover / Discard**.
- The browser `PlatformAdapter` uses IndexedDB for recovery and the File System Access API for open/save, falling back to download/upload.

## 5. Size and performance budget
- `project.json` for a fully framed 3,000 sq ft house should be **< 2 MB**, because generated parts are not stored.
- If `cache/` is present and its key matches, open time is under 2 s. Otherwise generation runs at full speed in the worker pool (under 5 s).

## 6. Interchange (exports)
| Format | Content | Package |
|---|---|---|
| `.glb` | Scene (resolved parts, instanced), materials | desktop viewport exporter |
| `.stl` | Selection as a merged mesh (for 3D printing a model) | geometry |
| `.dxf` | 2D views (plan/elevation/section) | drawings |
| `.pdf` | Sheets, material list, cut list, cut diagrams | drawings / bom |
| `.csv` | Material list, cut list | bom |
| `.json` | Material list (the same shape as the cloud snapshot) | bom |
