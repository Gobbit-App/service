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

export default defineConfig({
  test: {
    ...(process.env.GITHUB_ACTIONS === 'true' && {
      reporters: ['default', ['github-actions', { jobSummary: { title: summaryTitle } }]],
    }),
    projects: [
      {
        test: {
          name: 'unit',
          include: ['{apps,packages,e2e,infra,scripts}/**/*.test.ts'],
          exclude: [
            '**/*.int.test.ts',
            '**/*.search.test.ts',
            '**/node_modules/**',
            'apps/web/src/**',
          ],
          environment: 'node',
        },
      },
      'apps/web/vitest.config.ts',
      {
        test: {
          name: 'integration',
          include: ['{apps,packages}/**/*.int.test.ts'],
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
