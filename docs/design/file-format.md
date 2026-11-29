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

**Implementation notes (`@homecad/file-format`)**
- `writeHcad(doc, { appVersion, now, resolver?, assets?, thumbnail? })` returns `Result<bytes>`; it refuses invalid documents, stamps `updatedAt`, and (given a resolver) freezes referenced catalog items first. Output is byte-for-byte deterministic: sorted-key JSON, fixed zip timestamps, entries in sorted order. Binary assets are stored uncompressed.
- `readHcad(bytes)` returns the document, manifest, warnings, assets and thumbnail. Structural problems are errors (`NOT_A_ZIP`, `NOT_HOMECAD`, `BAD_MANIFEST`, `NEWER_FORMAT`, `NEWER_SCHEMA`, `MISSING_PROJECT`, `INVALID_JSON`, `MIGRATION_FAILED`, `INVALID_PROJECT`); checksum mismatches, missing optional files and unknown fields are **warnings** so a damaged or slightly newer file can still be opened.
- The manifest also carries `projectId` and `projectName` so `peekHcad(bytes)` can fill a recent-files list from the manifest and thumbnail alone.
- The schema version in `project.json` wins over the manifest's if they disagree.
- Atomic writes (temp file, fsync, rename, `.bak`) and recovery files belong to the platform adapter (P2-02/P2-08); this package only produces and consumes bytes. The optional `cache/` folder is not written yet.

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
3. Write the zip to `<name>.hcad.tmp` in the same directory, fsync, copy the previous file to `<name>.hcad.bak`, then rename the tmp file over `<name>.hcad`. Implemented by the Rust `save_atomic` command (see `design/platform.md`).
4. Update the recent-files list (Tauri `plugin-store`).

## 4. Autosave and recovery
- Every 60 s (configurable) while dirty, write `<appData>/recovery-<projectId>.hcad` (same format, no cache folder) and a small `recovery-<projectId>.json` (project name, source file, time) that lists it. The data file is written first, so a half-written entry is never offered.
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
