// Post-deploy checks against the live GitHub Pages site (no emulator, no local server).
// Run: npx playwright test -c playwright.live.config.ts   (LIVE_URL overrides the default)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/live',
  workers: 1,
  retries: 1, // Pages' CDN can be slow right after a deploy
  reporter: 'list',
  use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 }, actionTimeout: 15_000, serviceWorkers: 'allow' },
});
