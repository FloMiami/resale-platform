// The live site: loads, exact production CSP, frame-buster, manifest and SW, golden calculator numbers,
// and the local-only (not configured) behavior. Uses a throwaway link generated here; nothing is synced.
import { expect, test } from '@playwright/test';
import { cspFor, PROD_FIRESTORE_ORIGIN } from '../../src/config/csp';
import { newSecret } from '../../src/crypto/link';
import { typeVermeerLow, VERMEER_LOW } from '../e2e/helpers';

const LIVE = process.env.LIVE_URL ?? 'https://flomiami.github.io/resale-platform/';

test('live: loads with the exact production CSP; manifest and service worker present', async ({ page, request }) => {
  const failed: string[] = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  const res = await page.goto(LIVE);
  expect(res!.status()).toBe(200);
  await expect(page.getByTestId('start-vault')).toBeVisible();
  const first = await page.evaluate(() => { const m = document.head.firstElementChild as HTMLMetaElement; return [m.tagName, m.httpEquiv, m.content]; });
  expect(first).toEqual(['META', 'Content-Security-Policy', cspFor(PROD_FIRESTORE_ORIGIN)]);
  const m = await (await request.get(new URL('manifest.webmanifest', LIVE).href)).json();
  expect(m.display).toBe('standalone');
  expect(new URL(m.start_url, LIVE).href).toBe(LIVE);
  const sw = await request.get(new URL('sw.js', LIVE).href);
  expect(sw.status()).toBe(200);
  expect(await sw.text()).not.toContain('__BUILD_ID__');
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(LIVE);
  expect(failed).toEqual([]);
});

test('live: frame-buster hides the app inside another site', async ({ page }) => {
  await page.route('https://framer.example/', (r) => r.fulfill({ contentType: 'text/html', body: `<iframe src="${LIVE}" width="360" height="600"></iframe>` }));
  await page.goto('https://framer.example/');
  await expect.poll(() => page.frames().some((f) => f.url().startsWith(LIVE)), { timeout: 20_000 }).toBe(true);
  const frame = page.frames().find((f) => f.url().startsWith(LIVE))!;
  await frame.waitForLoadState('load');
  await expect.poll(() => frame.evaluate(() => document.readyState)).toBe('complete');
  await page.waitForTimeout(1000);
  expect(await frame.evaluate(() => [getComputedStyle(document.documentElement).display, document.documentElement.classList.contains('top-ok')])).toEqual(['none', false]);
});

test('live: golden calculator numbers, local-only mode, fragment stripped, nothing sent', async ({ page, context }) => {
  const offOrigin: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(new URL(LIVE).origin + '/')) offOrigin.push(r.url()); });
  const secret = newSecret(); // throwaway, never stored outside this test browser
  await page.goto(LIVE + '#k=' + secret);
  await expect(page.getByTestId('not-configured')).toBeVisible();
  expect(page.url()).toBe(LIVE);
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('Vermeer BC1000XL (live check)');
  await page.locator('input[name=bid]').fill('6,900');
  await page.getByTestId('save-deal').click();
  await typeVermeerLow(page);
  await expect(page.getByTestId('expected-profit')).toHaveText(VERMEER_LOW.profit);
  await expect(page.getByTestId('expected-roi')).toHaveText(VERMEER_LOW.roi);
  await expect(page.getByTestId('total-cost')).toHaveText(VERMEER_LOW.total);
  await expect(page.getByTestId('break-even')).toHaveText(VERMEER_LOW.breakEven);
  await page.getByTestId('save-calc').click();
  await expect(page.getByTestId('pending')).toHaveText('1 saved on this phone');
  // stays on this phone across a reload, and offline
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('deal-card')).toContainText('Vermeer BC1000XL (live check)');
  expect(offOrigin).toEqual([]); // no Firestore, no third parties
});
