import { defineConfig, devices } from '@playwright/test';
import './lib/localhost-dns.cjs'; // every worker loads this config, so Node-side clients resolve *.localhost
import { webUrl } from './lib/stack';

// Run through `pnpm test:e2e` (run.ts), which brings the isolated stack up and writes the stack file.
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  use: { ...devices['Pixel 7'], baseURL: webUrl('/'), trace: 'retain-on-failure' },
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'junit.xml' }]],
  timeout: 15000,
});
