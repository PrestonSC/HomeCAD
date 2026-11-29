# @homecad/file-format

Reads and writes `.hcad` project files (docs/design/file-format.md): a zip holding `manifest.json` (versions and SHA-256
checksums), `project.json` (stable, sorted JSON), and optional `assets/` and `thumbnails/`.

```ts
const saved = writeHcad(doc, { appVersion, now, resolver });   // Result<Uint8Array>
const opened = readHcad(bytes);                                  // Result<{ doc, warnings, assets, thumbnail, migratedFrom }>
const info = peekHcad(bytes);                                    // manifest + thumbnail only
```

Adding a schema version: bump `SCHEMA_VERSION` in core, add a `Migration` in `src/migrations`, add a fixture under
`test/fixtures/vN/` and a test (AGENTS.md rule 4). Pure bytes in, bytes out: file-system access lives in the platform adapter.
