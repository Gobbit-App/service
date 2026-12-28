import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const globalSetupPath = fileURLToPath(
  new URL('./packages/db/test/global-setup.ts', import.meta.url),
);

// Each `vitest run` appends its own block to the Actions job summary; the title tells them apart.
const summaryTitle =
  process.env.npm_lifecycle_event === 'test:search'
    ? 'Search eval'
    : 'Unit, web and integration tests';

// Assertions expect English dates; forked workers inherit this, whatever the machine's locale is.
process.env.LC_ALL = 'en_US.UTF-8';

const unitInclude = ['{apps,packages,e2e,infra,scripts}/**/*.test.ts'];
const unitExclude = [
  '**/*.int.test.ts',
  '**/*.search.test.ts',
  '**/node_modules/**',
  'apps/web/src/**',
];
const mocking = globSync(unitInclude, { exclude: unitExclude }).filter((file) =>
  readFileSync(file, 'utf8').includes('vi.mock('),
);

export default defineConfig({
  test: {
    ...(process.env.GITHUB_ACTIONS === 'true' && {
      reporters: ['default', ['github-actions', { jobSummary: { title: summaryTitle } }]],
    }),
    projects: [
      {
        test: {
          name: 'unit',
          include: unitInclude,
          exclude: [...unitExclude, ...mocking],
          environment: 'node',
          // Workers keep their module cache between files, which is where most of the time went.
          isolate: false,
        },
      },
      {
        // A module cached by an earlier file would slip past `vi.mock`.
        test: { name: 'unit-mocks', include: mocking, environment: 'node' },
      },
      'apps/web/vitest.config.ts',
      {
        test: {
          name: 'integration',
          include: ['{apps,packages,infra}/**/*.int.test.ts'],
          exclude: ['**/node_modules/**'],
          environment: 'node',
          globalSetup: [globalSetupPath],
          pool: 'forks',
          testTimeout: 30000,
          hookTimeout: 120000,
        },
      },
      {
        // D81: `pnpm test:search` — the search eval, not part of `pnpm test`.
        test: {
          name: 'search',
          include: ['apps/api/test/**/*.search.test.ts'],
          exclude: ['**/node_modules/**'],
          environment: 'node',
          globalSetup: [globalSetupPath],
          pool: 'forks',
          fileParallelism: false,
          testTimeout: 120000,
          hookTimeout: 300000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/shared/src/**', 'apps/api/src/**', 'apps/web/src/**'],
      exclude: [
        '**/*.test.{ts,tsx}',
        'apps/api/src/server.ts',
        'apps/web/src/main.tsx',
        'apps/web/src/routeTree.gen.ts',
        'apps/web/src/test/**',
      ],
      thresholds: {
        'packages/shared/src/**': { lines: 90 },
        'apps/api/src/**': { lines: 80 },
        'apps/web/src/**': { lines: 70 },
      },
    },
  },
});
