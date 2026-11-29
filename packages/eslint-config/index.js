import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Packages that must stay pure TypeScript (ADR / AGENTS.md rule 2). */
export const DOMAIN_PACKAGES = [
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

const FORBIDDEN_IN_DOMAIN = [
  { name: 'react', message: 'Domain packages are pure TS (no React).' },
  { name: 'react-dom', message: 'Domain packages are pure TS (no React).' },
  { name: 'three', message: 'Build three.js geometry only in apps/desktop/src/viewport.' },
];

const DOM_GLOBALS = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'HTMLElement',
];

const base = tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/src-tauri/**',
      '**/node_modules/**',
      'docs/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ExportDefaultDeclaration',
          message: 'No default exports (see docs/engineering/conventions.md).',
        },
      ],
    },
  },
);

const domain = DOMAIN_PACKAGES.map((name) => ({
  files: [`packages/${name}/**/*.ts`],
  languageOptions: { globals: {} },
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: FORBIDDEN_IN_DOMAIN,
        patterns: [
          {
            group: ['@tauri-apps/*', 'three/*', '@react-three/*'],
            message: 'Not allowed in domain packages.',
          },
        ],
      },
    ],
    'no-restricted-globals': ['error', ...DOM_GLOBALS],
    // Generators must be deterministic (ADR-0004).
    'no-restricted-properties': [
      'error',
      { object: 'Math', property: 'random', message: 'Non-deterministic: inject a seed.' },
      { object: 'Date', property: 'now', message: 'Non-deterministic: inject a clock.' },
    ],
  },
}));

const react = [
  {
    files: ['apps/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
];

const nodeFiles = [
  {
    files: [
      '**/*.config.{js,ts,cjs,mjs}',
      '**/*.cjs',
      '**/*.mjs',
      'packages/eslint-config/**',
      '**/scripts/**',
    ],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-restricted-syntax': 'off', '@typescript-eslint/no-require-imports': 'off' },
  },
  // default exports are required by tooling configs
];

export const config = [...base, ...domain, ...react, ...nodeFiles];
