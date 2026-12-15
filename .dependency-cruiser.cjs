/**
 * Architecture rules (docs/ARCHITECTURE.md §3), checked in CI with `pnpm check:arch`.
 * Paths to node_modules are matched without `^` because pnpm resolves them to
 * node_modules/.pnpm/<pkg>@<version>/node_modules/<pkg>/….
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular imports make modules hard to understand and to test.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-is-pure',
      severity: 'error',
      comment: 'src/core only depends on itself and zod: no framework, browser API or storage.',
      from: { path: '^src/core/', pathNot: '[.]test[.]ts$' },
      to: {
        pathNot: ['^src/core/', 'node_modules/zod/'],
      },
    },
    {
      name: 'pages-never-write',
      severity: 'error',
      comment: 'Pages read the database but every write goes through a background command.',
      from: { path: '^src/(ui|entrypoints)/', pathNot: '^src/entrypoints/background[.]ts$' },
      to: { path: '^src/(db/write|background)/' },
    },
    {
      name: 'pages-read-without-dexie',
      severity: 'error',
      comment:
        'Dexie is the background writer library. Pages and db/read use plain IndexedDB, which keeps Dexie out of the popup budget (docs/ARCHITECTURE.md §8).',
      from: {
        path: '^src/(ui|entrypoints|db/read|db/names)',
        pathNot: ['^src/entrypoints/background[.]ts$', '[.]test[.]tsx?$'],
      },
      to: {
        path: ['node_modules/dexie/', '^src/db/(schema|write/|meta|aggregates)'],
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'db-below-ui-and-platform',
      severity: 'error',
      comment: 'The data layer must not depend on UI, platform adapters or the background.',
      from: { path: '^src/db/' },
      to: { path: '^src/(ui|platform|background|entrypoints)/' },
    },
    {
      name: 'platform-is-thin',
      severity: 'error',
      comment: 'Platform adapters wrap browser APIs only; they do not depend on app layers.',
      from: { path: '^src/platform/' },
      to: { path: '^src/(ui|db|background|messaging|entrypoints)/' },
    },
    {
      name: 'no-test-code-in-app',
      severity: 'error',
      from: { path: '^src/', pathNot: '[.]test[.]tsx?$' },
      to: { path: '([.]test[.]tsx?$|^tests/)' },
    },
    {
      name: 'no-dev-dependencies-in-app',
      severity: 'error',
      comment:
        'Shipped code only imports production dependencies. wxt/browser and wxt/utils/* are small runtime helpers bundled into the extension.',
      from: { path: '^src/', pathNot: '[.]test[.]tsx?$' },
      to: { dependencyTypes: ['npm-dev'], pathNot: ['node_modules/wxt/'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)([.]output|[.]wxt|coverage)/' },
    // TypeScript 7.0 has no JavaScript API, so sources are parsed with swc.
    parser: 'swc',
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.json'],
    },
  },
};
