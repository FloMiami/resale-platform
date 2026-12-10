// T19: the production build, served by `vite preview` at /resale-platform/ exactly as Pages serves it.
import { test, expect } from '@playwright/test';
import { cspFor, PROD_FIRESTORE_ORIGIN } from '../../src/config/csp';
import { newSecret } from '../../src/crypto/link';

const P = 'http://127.0.0.1:4174/resale-platform/';

test('preview: assets load, CSP is the production one, not-configured state, SW scope, offline shell', async ({ page, context }) => {
  const failed: string[] = [];
  const offOrigin: string[] = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4174/')) offOrigin.push(r.url()); });
  await page.goto(P);
  await expect(page.getByTestId('start-vault')).toBeVisible();
  const csp = await page.evaluate(() => { const m = document.head.firstElementChild as HTMLMetaElement; return [m.httpEquiv, m.content]; });
  expect(csp).toEqual(['Content-Security-Policy', cspFor(PROD_FIRESTORE_ORIGIN)]);
  expect(await page.evaluate(() => 'tester' in window || '__engine' in window)).toBe(false);
  // open with a throwaway link: no Firebase config yet, so it works on this phone only and says so
  const secret = newSecret();
  await page.goto('about:blank');
  await page.goto(P + '#k=' + secret);
  await expect(page.getByTestId('not-configured')).toBeVisible();
  expect(page.url()).toBe(P);
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('Local only');
  await page.locator('input[name=bid]').fill('1,000');
  await page.getByTestId('save-deal').click();
  await expect(page.getByTestId('pending')).toHaveText('1 saved on this phone');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(P);
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('deal-card')).toContainText('Local only');
  expect(failed).toEqual([]);
  expect(offOrigin).toEqual([]); // no Firestore, no third parties
});
