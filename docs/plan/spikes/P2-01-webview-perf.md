# P2-01: WebView rendering spike

**Question (ADR-0001):** does the WebView Tauri uses on each OS (WKWebView on macOS, WebView2 on Windows, WebKitGTK on
Linux) draw a fully framed house at **30 fps or better** (NFR-1)? If Linux does not, we ship the Linux build on Electron
behind the same `PlatformAdapter`.

**Status: tooling done, baseline measured, real-hardware numbers still needed.** I could only run this on a Linux
sandbox with **no GPU**, so the numbers below are CPU-rasterizer floors. They prove the harness works and give a
comparison point; they say nothing about Mac, Windows or a Linux machine with a GPU. **Please run the two commands below on each
machine and add the rows to the results table.**

## The test scene

~50,000 instanced boxes (an `InstancedMesh` per batch), 20 distinct geometries × 3 materials = **60 draw calls**
and 600,000 triangles, lit by a hemisphere and a directional light, antialiased, at the window's size. That is the batching the real
viewport will use (one batch per `(geometryHash, materialKey)`, docs/design/geometry-and-rendering.md §3.1) and a lattice that keeps
nearly every batch in view, which is harder than a real house. The camera is driven by the real `OrbitControls` with auto-rotate. Z-up, as in the app.

What it reports:

| Field | Meaning |
|---|---|
| `orbit.avgFps` / `low1PctFps` | frame pacing while orbiting; the average hides stutter, so the 1% low (the rate of the slowest 1% of frames) matters too. Capped by the display refresh rate |
| `renderCallMs` | JavaScript-side cost of submitting a frame. On a real GPU this is the CPU cost of 60 draw calls and should be a few ms |
| `uncapped.fps` | back-to-back frames, each ending in a one-pixel readback so the GPU must finish: what the machine can sustain, regardless of vsync. Use this to see headroom above 60 |
| `verdict` | `pass`: average and 1% low both ≥ 30; `marginal`: average ≥ 30 but it dips below; `fail`: average < 30 |

## How to run

```bash
pnpm install
pnpm bench:tauri            # inside the real native window: the actual WebView of this OS (builds a debug binary first)
pnpm bench:web -- --headed  # the same scene in Chromium on the same machine, for comparison
```

- Both print the JSON report and save it to `apps/desktop/bench-results/` (git-ignored). Paste the key numbers into the table below, or attach the JSON.
- Options (both commands): `--seconds=8 --instances=50000 --dpr=1 --warmup=30`. `--dpr=1` is "performance mode" (no retina scaling), worth trying if the default fails.
- `bench:tauri` opens a window for ~10-40 s and then quits by itself. `--release` uses a release build; `--no-build` re-runs the existing binary.
- `bench:web` without `--headed` runs headless Chromium, which uses the software rasterizer. **Use `--headed` on a machine with a GPU.**
- Linux needs the Tauri system libraries (`libwebkit2gtk-4.1-dev libsoup-3.0-dev librsvg2-dev libayatana-appindicator3-dev patchelf`).
- Interactive: open the app with `?bench` in any browser (`pnpm dev:web`, then `/?bench&seconds=10`), and the page has "Run again" and "Copy JSON".

Running the Tauri and Chromium numbers *on the same machine* is the important comparison. If Chromium passes and the WebView
does not, the WebView is the problem and the fallback applies. If both fail, the machine or the scene is.

## Decision rule

| Result on a real GPU | Decision |
|---|---|
| macOS and Windows pass | No action. WKWebView and WebView2 are modern and GPU-accelerated |
| Linux (WebKitGTK) passes | Keep Tauri everywhere (ADR-0001 unchanged) |
| Linux marginal or fails, Chromium on the same machine passes | Try the mitigations below. If still short: ship Linux on Electron (about a week, because no UI code touches Tauri directly) |
| Linux and Chromium both fail | The scene is too heavy for that GPU: fix the renderer (more LOD, fewer draw calls) rather than the shell |

**Mitigations to try on Linux before giving up on WebKitGTK:**
`WEBKIT_DISABLE_DMABUF_RENDERER=1`, `WEBKIT_DISABLE_COMPOSITING_MODE=1` (known fixes for broken or slow GPU paths on some
Wayland and NVIDIA setups), `--dpr=1`, and turning antialiasing off. Record which one helped.

## Results

### Baseline: Linux sandbox, **no GPU** (CPU rasterizer), 4 cores, 1440×900, 50,000 instances

| Runtime | Rasterizer | Orbit avg fps | 1% low | Submit (avg) | Verdict |
|---|---|---:|---:|---:|---|
| Chromium (headless) | SwiftShader | 0.77 | 0.69 | 1.5 ms | fail (expected) |
| Tauri window (WebKitGTK, Xvfb) | Mesa software GL | 3.72 | 3.14 | 68.9 ms | fail (expected) |

These are CPU-rendered frames and are only useful as a reference; they confirm the scene and the harness work in both runtimes. They are not a
verdict on any hardware. Two things they do show: `webgl.renderer` is **masked** by WebKit (it reports "Apple GPU" on Linux with no GPU, so
the name cannot prove a GPU is in use), and WebKit does the drawing inside the WebView process (submit 69 ms) where Chromium hands it to a separate GPU process (submit 1.5 ms).
On a real GPU, the submit time is the number to watch.

### Real hardware: to fill in

| Machine (CPU / GPU / OS) | Runtime | Display | Orbit avg fps | 1% low | Uncapped fps | Submit (avg) | Verdict |
|---|---|---|---:|---:|---:|---:|---|
| _e.g. MacBook Air M1, macOS 14_ | Tauri (WKWebView) | | | | | | |
| | Chromium `--headed` | | | | | | |
| _e.g. Windows 11, Intel Iris Xe_ | Tauri (WebView2) | | | | | | |
| | Chromium `--headed` | | | | | | |
| _e.g. Ubuntu 24.04, integrated GPU_ | Tauri (WebKitGTK) | | | | | | |
| | Chromium `--headed` | | | | | | |

### Decision

**Pending real-hardware numbers.** Until they exist, ADR-0001 stands (Tauri on all three), and the Electron fallback is not started.
