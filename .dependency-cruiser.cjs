/**
 * Layering rules from docs/architecture/overview.md §3. Keep ALLOWED in sync with each package.json.
 * Verified by `pnpm lint:deps` (part of `pnpm lint`).
 */
const ALLOWED = {
  units: [],
  core: ['units'],
  catalog: ['core', 'units'],
  geometry: ['core', 'catalog', 'units'],
  site: ['core', 'geometry', 'units'],
  assemblies: ['core', 'catalog', 'geometry', 'site', 'units'],
  bom: ['core', 'catalog', 'geometry', 'assemblies', 'units'],
  drawings: ['core', 'catalog', 'geometry', 'assemblies', 'units'],
  'file-format': ['core', 'catalog', 'units'],
  sync: ['core', 'units'],
  ui: [],
};
const DOMAIN = [
  'units',
  'core',
  'catalog',
  'geometry',
  'assemblies',
  'site',
  'bom',
  'drawings',
  'file-format',
];
const ALL = Object.keys(ALLOWED);

const layering = ALL.map((name) => ({
  name: `layering-${name}`,
  severity: 'error',
  comment: `@homecad/${name} may only depend on: ${ALLOWED[name].join(', ') || '(nothing internal)'}`,
  from: { path: `^packages/${name}/` },
  to: {
    path: '^packages/([^/]+)/',
    pathNot: [
      `^packages/${name}/`,
      ...ALLOWED[name].map((d) => `^packages/${d}/`),
      '^packages/tsconfig/',
    ],
  },
}));

module.exports = {
  forbidden: [
    ...layering,
    {
      name: 'domain-no-ui-libs',
      severity: 'error',
      comment: 'Domain packages are pure TS: no react, three, tauri.',
      from: { path: `^packages/(${DOMAIN.join('|')})/` },
      to: { path: '(^|/)node_modules/(react|react-dom|three|@react-three|@tauri-apps)(/|$)' },
    },
    {
      name: 'mobile-limited-deps',
      severity: 'error',
      comment: 'Mobile only uses sync, ui and units (ADR-0002).',
      from: { path: '^apps/mobile/' },
      to: { path: '^packages/', pathNot: '^packages/(sync|ui|units|tsconfig)/' },
    },
    {
      name: 'no-apps-cross-import',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/([^/]+)/', pathNot: '^apps/$1/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.depcruise.json' },
    exclude: { path: '(^|/)(dist|build|coverage|src-tauri)/' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
