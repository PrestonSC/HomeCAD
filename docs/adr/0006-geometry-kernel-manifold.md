# ADR-0006: Mesh-based geometry with manifold-3d for CSG

- Status: Accepted
- Date: 2026-11-29

## Context
Nearly every physical part is a prism (an extruded profile) or a slab (an extruded outline), plus cuts: miters, bevels, notches,
holes, birdsmouths. Terrain and pools need boolean cut/fill. Drawings need planar slices and silhouettes.

## Decision
- Represent part geometry procedurally: `profile` or `outline` + `extrusion` + an ordered list of `ops`.
- Build the base solid analytically, in TS: a fast path for unmodified boxes and prisms, with no CSG at all.
- Apply `ops` with **manifold-3d** (WASM). It gives guaranteed-manifold booleans, `slice(z)` for plan cuts, and
  `project()` for silhouettes. It runs in workers and in Node.
- Output plain `MeshData { positions: Float32Array; normals: Float32Array; indices: Uint32Array; edges?: Float32Array }`
  plus feature-edge line segments for hidden-line drawing.
- Content-addressed cache: `geometryHash = hash(kind, profile, dims, ops)`.

## Consequences
- Curved freeform surfaces (pool freeform walls, curved paths) are faceted. Chord tolerance is configurable (default 2 mm).
- No exact B-rep. Dimensions in drawings come from the semantic model (part params), not from mesh vertices.
- If we ever need STEP export or exact fillets, add OpenCascade.js as an optional exporter only.
