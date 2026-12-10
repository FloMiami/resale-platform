import { cspFor } from '../../src/config/csp';
import { BASE, expect, LINK, openApp, SECRET, test } from './helpers';

test('open_with_key @webkit', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Deals' })).toBeVisible();
  expect(page.url()).toBe(BASE);
  expect(await page.evaluate(() => localStorage.getItem('vault.secret'))).toBe(SECRET);
});

test('fragment_stripped_before_firebase', async ({ page }) => {
  const seen: string[] = [];
  await page.route('**/assets/firestoreStore-*.js', async (route) => {
    seen.push('chunk:' + (await page.evaluate(() => location.href)));
    await route.continue();
  });
  await page.addInitScript(() => {
    const log = ((window as unknown as { __net: string[] }).__net = [] as string[]);
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...a: unknown[]) {
      log.push(location.href);
      return (open as (...x: unknown[]) => void).apply(this, a);
    } as typeof open;
    const f = window.fetch;
    window.fetch = (...a: Parameters<typeof fetch>) => { log.push(location.href); return f(...a); };
  });
  await openApp(page);
  await expect(page.getByTestId('pending')).toHaveText(/All synced/, { timeout: 20_000 });
  const net = await page.evaluate(() => (window as unknown as { __net: string[] }).__net);
  expect(seen.length).toBe(1);
  for (const s of [...seen, ...net]) expect(s).not.toContain('#');
  expect(net.length).toBeGreaterThan(0);
});

test('no_key_no_network', async ({ page, requests }) => {
  await page.goto(BASE);
  await expect(page.getByTestId('start-vault')).toBeVisible();
  await expect(page.getByText('Paste your link', { exact: true })).toBeVisible();
  await expect(page.getByTestId('welcome-scan')).toBeVisible();
  await page.waitForTimeout(1500);
  const urls = requests.map((r) => r.url());
  expect(urls.filter((u) => !u.startsWith('http://127.0.0.1:4173/'))).toEqual([]);
  expect(urls.some((u) => u.includes('firestoreStore'))).toBe(false);
});

test('bad_key_rejected', async ({ page }) => {
  await page.goto(BASE + '#k=not-a-real-secret');
  await expect(page.getByTestId('bad-key')).toBeVisible();
  expect(page.url()).toBe(BASE);
  expect(await page.evaluate(() => [localStorage.getItem('vault.secret'), localStorage.getItem('vault.pendingNew')])).toEqual([null, null]);
});

test('paste_link_flow', async ({ page }) => {
  await page.goto(BASE);
  await page.locator('input[name=pasteLink]').fill(LINK);
  await page.getByTestId('paste-open').click();
  await expect(page.getByRole('heading', { name: 'Deals' })).toBeVisible();
  expect(page.url()).toBe(BASE);
});

test('csp_meta_first_and_exact', async ({ page }) => {
  await page.goto(BASE);
  const first = await page.evaluate(() => {
    const el = document.head.firstElementChild as HTMLMetaElement;
    return { tag: el.tagName, equiv: el.httpEquiv, content: el.content };
  });
  expect(first).toEqual({ tag: 'META', equiv: 'Content-Security-Policy', content: cspFor('http://127.0.0.1:8080') });
});

test('frame_buster', async ({ page, context }) => {
  // top-level: visible
  await page.goto(BASE);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).display)).toBe('block');
  // framed by another origin: stays hidden
  const framer = await context.newPage();
  await framer.route('http://127.0.0.1:4173/framer.html', (r) => r.fulfill({ contentType: 'text/html', body: `<iframe src="${BASE}" width="360" height="600"></iframe>` }));
  await framer.goto('http://127.0.0.1:4173/framer.html');


  await expect.poll(() => framer.frames().some((f) => f.url().startsWith(BASE))).toBe(true);
  const frame = framer.frames().find((f) => f.url().startsWith(BASE))!;
  await frame.waitForLoadState('load');
  await expect.poll(() => frame.evaluate(() => document.readyState)).toBe('complete');
  expect(await frame.evaluate(() => getComputedStyle(document.documentElement).display)).toBe('none');
  expect(await frame.evaluate(() => document.documentElement.classList.contains('top-ok'))).toBe(false);
});
