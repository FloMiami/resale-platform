import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
export const BASE = `http://127.0.0.1:${PORT}/resale-platform/`;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: { baseURL: BASE, trace: 'off', serviceWorkers: 'allow', actionTimeout: 15_000 },
  webServer: [
    {
      command: `npm run build:test && npx vite preview --outDir dist-test --base=/resale-platform/ --port ${PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
      url: BASE,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // T19: the production build, exactly as Pages serves it, at /resale-platform/.
      command: 'npm run build && npx vite preview --base=/resale-platform/ --port 4174 --strictPort --host 127.0.0.1 --bypass-lock',
      url: 'http://127.0.0.1:4174/resale-platform/',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'chromium', testIgnore: /preview\.spec\.ts$/, use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } } },
    { name: 'webkit', testIgnore: /preview\.spec\.ts$/, use: { ...devices['iPhone 14'] }, grep: /@webkit/ },
    { name: 'preview', testMatch: /preview\.spec\.ts$/, use: { ...devices['Pixel 7'], baseURL: 'http://127.0.0.1:4174/resale-platform/' } },
  ],
});
