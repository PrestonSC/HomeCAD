# ADR-0007: The 3D viewport is plain three.js, not React Three Fiber

- Status: Accepted
- Date: 2026-11-29

## Context
The plan (P2-04) said "R3F canvas". The viewport is one long-lived object that owns a WebGL context, a camera driven by pure math,
an on-demand render loop and pointer input. Later it will draw tens of thousands of instanced parts (P2-05) and an ID-buffer
picking pass (P2-06), updated from diffs of the derived store rather than from React state.

## Decision
- Use **three.js directly**, wrapped in one imperative class (`Viewport3D`). React only mounts it (`ViewportPanel`) and passes in a bridge for actions.
- All camera behaviour lives in pure functions (`view-state.ts`) with property tests: orbit, pan, zoom-to-cursor, standard views, framing.
- Render **on demand**: a frame is drawn only after something changed (input, resize, animation, theme).
- The camera is a turntable (yaw and pitch around a target, Z up, pitch clamped to the poles), so the model never rolls.
- The view cube is a second small scene drawn into the corner of the same canvas.
- State worth testing from outside is mirrored into `data-*` attributes on the viewport element (`data-view`, `data-projection`, `data-yaw`…).

## Consequences
- No React reconciliation sits between the document and the GPU; batch updates stay cheap and predictable.
- We give up R3F's declarative scene and ecosystem helpers; anything we want from them (orbit controls, drei) we write once, with tests.
- Tools (P3) will draw previews into a transient scene owned by `Viewport3D` rather than as React children.
