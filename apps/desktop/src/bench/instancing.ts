import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  summarizeFrames,
  TARGET_FPS,
  verdict,
  mean,
  percentile,
  type FrameStats,
  type Verdict,
} from './stats';

export interface BenchOptions {
  /** Total instances across all batches. NFR-1 scene: ~50,000. */
  readonly instances?: number;
  readonly geometries?: number;
  readonly materials?: number;
  /** Seconds to measure after warm-up. */
  readonly seconds?: number;
  readonly warmupFrames?: number;
  /** Cap the device pixel ratio (1 = performance mode). */
  readonly maxDpr?: number;
  readonly runtime: 'tauri' | 'web';
}

export interface BenchReport {
  readonly schema: 1;
  readonly runtime: 'tauri' | 'web';
  readonly userAgent: string;
  readonly platform: string;
  readonly cores: number;
  readonly webgl: {
    readonly version: string;
    readonly vendor: string;
    readonly renderer: string;
    readonly maxTextureSize: number;
  } | null;
  readonly devicePixelRatio: number;
  readonly canvas: { readonly width: number; readonly height: number };
  readonly scene: {
    readonly instances: number;
    readonly geometries: number;
    readonly materials: number;
    readonly batches: number;
    readonly drawCalls: number;
    readonly triangles: number;
  };
  readonly setupMs: number;
  readonly measuredSeconds: number;
  /** Animation-frame pacing while orbiting (capped by the display refresh rate under vsync). */
  readonly orbit: FrameStats;
  /** Time spent submitting each frame on the JS side. */
  readonly renderCallMs: { readonly avg: number; readonly p95: number };
  /** Renders back-to-back, each followed by a one-pixel readback so the GPU must finish: what it sustains regardless of vsync. */
  readonly uncapped: { readonly frames: number; readonly avgFrameMs: number; readonly fps: number };
  readonly targetFps: number;
  readonly verdict: Verdict;
  readonly notes: readonly string[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Deterministic pseudo-random so every run draws the same scene. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * The stress scene from ADR-0001 / P2-01: ~50k instanced boxes in 20 geometries × 3 materials (60 draw calls,
 * like the real `(geometryHash, materialKey)` batching), lit and orbited with the real OrbitControls code path.
 * Units are metres here; the app itself works in mm.
 */
export async function runInstancingBench(
  canvasParent: HTMLElement,
  options: BenchOptions,
): Promise<BenchReport> {
  const instances = options.instances ?? 50_000;
  const geometryCount = options.geometries ?? 20;
  const materialCount = options.materials ?? 3;
  const seconds = options.seconds ?? 8;
  const warmup = options.warmupFrames ?? 30;
  const notes: string[] = [];

  const t0 = performance.now();
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio || 1, options.maxDpr ?? 2);
  renderer.setPixelRatio(dpr);
  const width = Math.max(1, canvasParent.clientWidth || window.innerWidth);
  const height = Math.max(1, canvasParent.clientHeight || window.innerHeight);
  renderer.setSize(width, height);
  canvasParent.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x1f2937);
  scene.add(new HemisphereLight(0xffffff, 0x445566, 1.6));
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(30, -40, 60);
  scene.add(sun);

  const camera = new PerspectiveCamera(45, width / height, 0.1, 500);
  camera.up.set(0, 0, 1); // Z-up, like the app (ADR-0003)
  camera.position.set(38, -38, 24);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(12, 12, 5);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 6;

  // 20 "lumber-like" box geometries, 3 materials, instances laid on a lattice so most batches stay in view.
  const rand = lcg(1234);
  const geometries = Array.from(
    { length: geometryCount },
    (_, i) => new BoxGeometry(0.038 + (i % 4) * 0.03, 0.089 + (i % 3) * 0.05, 0.6 + (i % 7) * 0.35),
  );
  const materials = [0xd9b98a, 0xa39b6c, 0xc8c3b8]
    .slice(0, materialCount)
    .map((c) => new MeshStandardMaterial({ color: c, roughness: 0.85 }));
  const batches = geometryCount * materialCount;
  const perBatch = Math.ceil(instances / batches);
  const m = new Matrix4();
  let placed = 0;
  let triangles = 0;
  for (let g = 0; g < geometryCount; g++) {
    for (let k = 0; k < materialCount; k++) {
      const count = Math.min(perBatch, instances - placed);
      if (count <= 0) break;
      const mesh = new InstancedMesh(geometries[g]!, materials[k]!, count);
      for (let i = 0; i < count; i++) {
        const n = placed + i;
        const x = (n % 50) * 0.5;
        const y = (Math.floor(n / 50) % 50) * 0.5;
        const z = Math.floor(n / 2500) * 0.55;
        m.makeRotationZ((rand() - 0.5) * 0.2).setPosition(x + rand() * 0.05, y + rand() * 0.05, z);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      placed += count;
      triangles += count * 12; // a box is 12 triangles
    }
  }

  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const webgl = {
    version: String(gl.getParameter(gl.VERSION)),
    vendor: String(dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
    renderer: String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    ),
    maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
  };
  // WebKit reports a generic "Apple GPU" on every OS to limit fingerprinting, so the name cannot prove a GPU is in use.
  if (/Apple/i.test(webgl.vendor) && !/mac|iphone|ipad/i.test(navigator.platform)) {
    notes.push(
      'The WebView masks the GPU name (WebKit reports "Apple GPU" everywhere). Confirm a real GPU is present; on a machine without one this is software rendering.',
    );
  }
  if (/swiftshader|llvmpipe|software|softpipe/i.test(webgl.renderer))
    notes.push(
      'SOFTWARE RENDERING: no GPU was used, so these numbers are a floor, not a measurement of real hardware.',
    );

  const setupMs = performance.now() - t0;

  // ── orbit with the real controls, paced by requestAnimationFrame ──
  const frameGaps: number[] = [];
  const submitMs: number[] = [];
  await new Promise<void>((resolve) => {
    let frame = 0;
    let last = 0;
    let measureStart = 0;
    const tick = (now: number): void => {
      const dt = last === 0 ? 0.016 : (now - last) / 1000;
      controls.update(dt);
      const s = performance.now();
      renderer.render(scene, camera);
      const submit = performance.now() - s;
      if (frame >= warmup) {
        if (measureStart === 0) measureStart = now;
        frameGaps.push(now - last);
        submitMs.push(submit);
        if (now - measureStart >= seconds * 1000) return resolve();
      }
      last = now;
      frame++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const calls = renderer.info.render.calls;

  // ── uncapped: GPU-bound throughput, independent of vsync ──
  // `gl.finish()` does not reliably wait in browsers; reading one pixel back forces the GPU to complete the frame.
  const uncappedMs: number[] = [];
  const uncappedFrames = 40;
  const px = new Uint8Array(4);
  for (let i = 0; i < uncappedFrames; i++) {
    controls.update(0.016);
    const s = performance.now();
    renderer.render(scene, camera);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    uncappedMs.push(performance.now() - s);
  }
  const uncappedAvg = mean(uncappedMs);

  const orbit = summarizeFrames(frameGaps);
  if (orbit.avgFps > 55 && orbit.avgFps < 62)
    notes.push(
      'Orbit pacing sits at ~60 fps: the display refresh (vsync) is the cap. See `uncapped` for headroom.',
    );

  const report: BenchReport = {
    schema: 1,
    runtime: options.runtime,
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    cores: navigator.hardwareConcurrency,
    webgl,
    devicePixelRatio: dpr,
    canvas: { width: renderer.domElement.width, height: renderer.domElement.height },
    scene: {
      instances: placed,
      geometries: geometryCount,
      materials: materialCount,
      batches,
      drawCalls: calls,
      triangles,
    },
    setupMs: round2(setupMs),
    measuredSeconds: seconds,
    orbit,
    renderCallMs: { avg: round2(mean(submitMs)), p95: round2(percentile(submitMs, 95)) },
    uncapped: {
      frames: uncappedFrames,
      avgFrameMs: round2(uncappedAvg),
      fps: round2(1000 / uncappedAvg),
    },
    targetFps: TARGET_FPS,
    verdict: verdict(orbit),
    notes,
  };

  controls.dispose();
  renderer.dispose();
  for (const g of geometries) g.dispose();
  for (const mat of materials) mat.dispose();
  renderer.domElement.remove();
  return report;
}

export function formatReport(r: BenchReport): string {
  return [
    `verdict: ${r.verdict.toUpperCase()} (target ${r.targetFps} fps)`,
    `runtime: ${r.runtime}   platform: ${r.platform}   cores: ${r.cores}`,
    `GPU: ${r.webgl?.renderer ?? 'n/a'}   (${r.webgl?.version ?? 'no WebGL'})`,
    `scene: ${r.scene.instances.toLocaleString()} instances, ${r.scene.batches} batches, ${r.scene.drawCalls} draw calls, ${r.scene.triangles.toLocaleString()} triangles`,
    `canvas: ${r.canvas.width}x${r.canvas.height} @ dpr ${r.devicePixelRatio}`,
    `orbit: avg ${r.orbit.avgFps} fps, median ${r.orbit.medianFps}, 1% low ${r.orbit.low1PctFps}, p95 frame ${r.orbit.p95FrameMs} ms`,
    `submit: avg ${r.renderCallMs.avg} ms, p95 ${r.renderCallMs.p95} ms`,
    `uncapped: ${r.uncapped.fps} fps (${r.uncapped.avgFrameMs} ms/frame)`,
    ...r.notes.map((n) => `note: ${n}`),
  ].join('\n');
}
