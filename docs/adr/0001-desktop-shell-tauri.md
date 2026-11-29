# ADR-0001: Tauri 2 desktop shell, web-tech UI

- Status: Accepted
- Date: 2026-11-29

## Context
The app is desktop-first, with heavy 3D, native file access, and offline use. The candidates were Tauri 2, Electron, and a native toolkit
(Qt/C++ or Rust egui). We want one UI codebase that we can also run in a browser for development and e2e tests, and we want to
share components with the mobile PWA.

## Decision
Use **Tauri 2** with a React + three.js UI. All OS access goes through a `PlatformAdapter` interface, with
implementations for Tauri and for a plain browser (dev/e2e).

## Consequences
- Small bundles (~10–20 MB vs. ~150 MB for Electron), and a strict capability-based permission model.
- WebView differences: WKWebView (macOS), WebView2 (Windows), WebKitGTK (Linux). WebGL2 is available on all three.
  Linux WebKitGTK GPU performance can lag.
  - Mitigation: target WebGL2 only (no WebGPU requirement in v1). Keep a "performance mode" (lower LOD, no SSAO).
    Run a Phase 2 spike (`P2-01`) that measures a 50k-instance scene on all three OSes. The benchmark exists (`pnpm bench:tauri`); results so far are a no-GPU Linux baseline only, so **this decision is still open** (`docs/plan/spikes/P2-01-webview-perf.md`).
  - **Fallback:** if Linux performance fails NFR-1, ship the Linux build on Electron behind the same `PlatformAdapter`.
    That is about a 1-week effort because no UI code touches Tauri directly.
- Rust is used minimally. Domain logic stays in TypeScript, so it runs in workers, in Node tests, and in the mobile app if needed.
