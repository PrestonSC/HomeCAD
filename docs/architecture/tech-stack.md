# Tech stack

Pin exact versions in Phase 0 using the latest stable releases at that time. The majors listed here are the baseline the design assumes.

## Languages and tooling
| Tool | Use |
|---|---|
| TypeScript **5.9.x** (pinned: typescript-eslint requires TS < 6.1; revisit when it supports 6/7) (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | All app and domain code |
| Rust (stable) | Tauri shell only |
| pnpm 10 workspaces + Turborepo | Monorepo, task caching |
| Vite 6+ | Bundling for desktop UI and mobile PWA |
| Vitest | Unit, golden, and property tests |
| fast-check | Property-based tests (units parsing, cut optimizer, generators) |
| Playwright | E2E against the desktop web build and the mobile PWA |
| ESLint (flat config) + Prettier + dependency-cruiser | Lint, format, layering rules |
| Changesets (optional) | Versioning if packages are ever published |

## Desktop
| Library | Why |
|---|---|
| **Tauri 2** | Small native bundles, secure capability model, fs/dialog plugins, auto-updater. See ADR-0001 |
| React 19 | UI |
| **three.js** + **@react-three/fiber** + **@react-three/drei** | 3D viewport, instancing, controls, gizmos |
| three-mesh-bvh | Fast raycasting/picking on large meshes |
| **manifold-3d** (WASM) | Robust CSG for cuts, notches, holes, terrain cut/fill. Slice/project for drawings. See ADR-0006 |
| clipper2 (TS port, e.g. `clipper2-ts`, or the WASM build) | 2D polygon boolean/offset (setbacks, slab edges, paver fields, sheet nesting) |
| delaunator + constrained Delaunay (`cdt2d` or `poly2tri`) | Terrain TIN, polygon triangulation with holes |
| earcut | Fast polygon triangulation for flat faces |
| Zustand + Immer (`enablePatches`) | Document store, undo/redo patches |
| zod | Runtime schemas for the document and catalog (source of truth for TS types) |
| Comlink | Worker RPC |
| XState (v5) or hand-rolled finite-state machines | Interactive tool state machines |
| Radix UI primitives + Tailwind CSS 4 | Accessible UI components and styling |
| TanStack Table | Material list and cut list tables |
| fflate | Zip for the `.hcad` container |
| pdf-lib | PDF sheet export (vector paths from our SVG model) |
| ulid | Sortable unique IDs |
| `@tauri-apps/plugin-fs`, `plugin-dialog`, `plugin-store`, `plugin-updater`, `plugin-window-state` | Native integration |

## Mobile PWA
| Library | Why |
|---|---|
| React 19 + Vite + `vite-plugin-pwa` (Workbox) | Installable, offline-capable PWA |
| `@supabase/supabase-js` v2 | Auth + data |
| TanStack Query + `idb-keyval` / Dexie | Offline cache and mutation queue |
| Tailwind CSS 4 + `packages/ui` | Shared look and feel |

## Cloud
| Service | Use |
|---|---|
| **Supabase** | Auth (email OTP), Postgres with RLS for material lists, optional Realtime for live check-off between two phones |
| **Render** | Static site hosting for the PWA (`render.yaml`). No server needed in v1 |
| GitHub Actions | CI, and Tauri release builds (`tauri-apps/tauri-action`) |

## Things deliberately **not** used
- **Electron:** larger bundles. The Tauri risks (WebKitGTK WebGL on Linux) are accepted and mitigated in ADR-0001.
- **OpenCascade.js:** very heavy (~30 MB WASM) and slow to load. We do not need B-rep NURBS for lumber and masonry.
  Revisit only if curved freeform solids become a requirement.
- **A backend API server:** Supabase plus RLS covers v1. Supabase Edge Functions can be added later (invites, price lookups).
