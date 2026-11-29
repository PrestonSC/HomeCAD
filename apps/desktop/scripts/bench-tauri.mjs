// Runs the rendering benchmark inside the real Tauri window (the actual WebView of this OS) and prints the report.
//   pnpm bench:tauri               builds a debug binary if needed, runs it, prints the JSON
//   options: --seconds=8  --instances=50000  --dpr=1  --warmup=30  --release  --no-build
// Run this on every OS you care about (macOS: WKWebView, Windows: WebView2, Linux: WebKitGTK).
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const [k, v] = a.slice(2).split('=');
      return [k, v ?? true];
    }),
);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.platform === 'win32' ? 'homecad-desktop.exe' : 'homecad-desktop';
const targetDir = process.env.CARGO_TARGET_DIR ?? join(root, 'src-tauri', 'target');
const profile = args.release ? 'release' : 'debug';

if (!args['no-build']) {
  const r = spawnSync(
    'pnpm',
    ['exec', 'tauri', 'build', ...(args.release ? [] : ['--debug']), '--no-bundle'],
    { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
}
const bin = join(targetDir, profile, exe);
if (!existsSync(bin)) {
  console.error(`binary not found: ${bin}`);
  process.exit(1);
}

const outDir = join(root, 'bench-results');
mkdirSync(outDir, { recursive: true });
const out = join(
  outDir,
  `tauri-${process.platform}-${profile}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
);
const seconds = String(args.seconds ?? 8);
console.error(`running ${bin} for ~${seconds}s (a window will open)…`);

const child = spawn(bin, [], {
  env: {
    ...process.env,
    HOMECAD_BENCH: seconds,
    HOMECAD_BENCH_OUT: out,
    ...(args.instances ? { HOMECAD_BENCH_INSTANCES: String(args.instances) } : {}),
    ...(args.dpr ? { HOMECAD_BENCH_DPR: String(args.dpr) } : {}),
    ...(args.warmup ? { HOMECAD_BENCH_WARMUP: String(args.warmup) } : {}),
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const timeout = setTimeout(
  () => {
    console.error('timed out waiting for the benchmark');
    child.kill();
  },
  (Number(seconds) + 120) * 1000,
);
child.on('exit', () => {
  clearTimeout(timeout);
  if (existsSync(out) && statSync(out).size > 0) {
    console.log(readFileSync(out, 'utf8'));
    console.error(`\nsaved ${out}`);
  } else {
    console.error(
      'no report was written. The WebView may have failed to start WebGL; run with --no-build after checking the app opens normally.',
    );
    process.exit(1);
  }
});
