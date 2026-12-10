// T17: adversarial security sweep (spec AC-11, AC-12, AC-19).
import { fromB64url } from '../../src/crypto/b64';
import { WIRE_FIELDS } from '../../src/crypto/record';
import { addDeal, BASE, expect, LINK, openApp, rawDocs, SECRET, sweepScreens, test, waitSynced } from './helpers';

/** The secret in every encoding a leak could plausibly use. */
function encodings(secret: string): string[] {
  const bytes = Buffer.from(fromB64url(secret)!);
  const b64 = bytes.toString('base64');
  return [...new Set([
    secret, encodeURIComponent(secret), b64, b64.replace(/=+$/, ''), encodeURIComponent(b64),
    bytes.toString('hex'), bytes.toString('hex').toUpperCase(), '#k=' + secret, 'k=' + secret,
    Buffer.from(secret).toString('base64'), // base64 of the base64url text
  ])];
}

test('key_never_on_wire: URLs, headers, bodies, Referer and SW cache keys', async ({ page, context }) => {
  test.setTimeout(120_000);
  const seen: string[] = [];
  context.on('request', async (r) => {
    seen.push(r.url());
    seen.push(JSON.stringify(await r.allHeaders()));
    const body = r.postDataBuffer();
    if (body) { seen.push(body.toString('utf8')); seen.push(body.toString('base64')); }
  });
  await page.goto(LINK);
  await expect(page.getByTestId('pending')).toBeVisible();
  await addDeal(page, 'Leak check', '1,000');
  await waitSynced(page);
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('show-qr').click();
  await page.reload();
  await waitSynced(page);
  const cacheKeys = await page.evaluate(async () => {
    const out: string[] = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url);
    return out;
  });
  seen.push(...cacheKeys);
  expect(seen.length).toBeGreaterThan(10);
  const hay = seen.join('\n');
  for (const e of encodings(SECRET)) expect(hay.includes(e), `found ${e}`).toBe(false);
  expect(page.url()).toBe(BASE);
  expect(await page.evaluate(() => document.referrer)).toBe('');
});

test('no_console_key', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(m.text()));
  page.on('pageerror', (e) => logs.push(e.message + e.stack));
  await openApp(page);
  await addDeal(page, 'Console check', '1,000');
  await waitSynced(page);
  await page.goto(BASE + '#k=bad-key-value');
  await page.goto(LINK);
  await waitSynced(page);
  const all = logs.join('\n');
  for (const e of encodings(SECRET)) expect(all.includes(e)).toBe(false);
});

test('no_third_party_origins + zero CSP and Trusted Types violations on every screen', async ({ page }) => {
  test.setTimeout(90_000);
  const origins = new Set<string>();
  page.on('request', (r) => origins.add(new URL(r.url()).origin));
  await page.addInitScript(() => {
    (window as any).__v = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as any).__v.push(`${e.violatedDirective} ${e.blockedURI} ${e.sample}`));
  });
  const violations: string[] = [];
  await sweepScreens(page, async (name) => {
    violations.push(...(await page.evaluate(() => (window as any).__v.splice(0) as string[])).map((v) => `${name}: ${v}`));
  });
  // the QR libraries: draw (settings) and decode a photo (welcome scanner)
  const png = await page.getByTestId('qr-canvas').screenshot();
  await page.getByTestId('scan-qr').click();
  await page.getByTestId('qr-file').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('heading', { name: 'Deals' })).toBeVisible();
  violations.push(...(await page.evaluate(() => (window as any).__v as string[])));
  expect(violations).toEqual([]);
  expect([...origins].filter((o) => o !== 'null').sort()).toEqual(['http://127.0.0.1:4173', 'http://127.0.0.1:8080']);
});

const PAYLOADS = [
  '<img src=x onerror="window.__xss=1">',
  '"><script>window.__xss=2</script>',
  "javascript:window.__xss=3",
  '<svg onload=window.__xss=4>',
  '{{constructor.constructor("window.__xss=5")()}}',
  '</textarea><iframe srcdoc="<script>parent.__xss=6</script>">',
];

test('xss_escape_matrix: every text field renders as text', async ({ page }) => {
  test.setTimeout(240_000);
  await openApp(page);
  for (const [i, p] of PAYLOADS.entries()) {
    await page.getByTestId('nav-home').click();
    await page.getByTestId('add-deal').click();
    await page.getByTestId('type-chipper').click();
    await page.locator('input[name=makeModel]').fill(p);
    await page.locator('input[name=bid]').fill(String(1000 + i));
    await page.locator('details summary', { hasText: 'More details' }).click();
    for (const f of ['location', 'engineTier', 'serial', 'notes', 'auctionTz']) await page.locator(`input[name=${f}], textarea[name=${f}]`).first().fill(p);
    await page.getByTestId('save-deal').click();
    await expect(page.getByTestId('deal-title')).toHaveText(p);
    await page.getByTestId('tab-comps').click();
    const f = page.getByTestId('comp-form');
    await f.locator('input[name=compUrl]').fill('https://www.example.com/x');
    await f.locator('input[name=compDate]').fill('2026-11-01');
    await f.locator('input[name=compPrice]').fill('100');
    await f.getByLabel('Notes').fill(p);
    await f.getByLabel('Make').fill(p);
    await page.getByTestId('save-comp').click();
    await expect(page.getByTestId('comp-sold')).toContainText(p);
  }
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('deal-card')).toHaveCount(PAYLOADS.length);
  await waitSynced(page);
  await page.reload(); // and again from the synced, decrypted copies
  await expect(page.getByTestId('deal-card')).toHaveCount(PAYLOADS.length);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  // and long unbroken input never widens the 360 px layout
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.locator('#app iframe, #app script, #app svg[onload], #app img[onerror]').count()).toBe(0);
});

test('firestore_payload_shape: only the C-4 fields, and nothing readable', async ({ page }) => {
  await openApp(page);
  await addDeal(page, 'Plaintext Marker Vermeer', '6,900');
  await page.getByTestId('tab-comps').click();
  const f = page.getByTestId('comp-form');
  await f.locator('input[name=compUrl]').fill('https://www.example.com/secret-lot');
  await f.locator('input[name=compDate]').fill('2026-11-01');
  await f.locator('input[name=compPrice]').fill('12,345');
  await page.getByTestId('save-comp').click();
  await waitSynced(page);
  const docs = await rawDocs();
  expect(docs).toHaveLength(2);
  for (const d of docs) {
    expect(Object.keys(d.data).sort()).toEqual([...WIRE_FIELDS].sort());
    const flat = JSON.stringify(d.data);
    for (const leak of ['Plaintext', 'Vermeer', 'secret-lot', 'example.com', '12345', '12,345', '6900', 'chipper']) expect(flat).not.toContain(leak);
    expect(d.id).toMatch(/^[A-Za-z0-9_-]{22}$/); // random IDs, not derived from content
  }
});

test('test_builds_use_demo_project', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => { if (r.url().includes(':8080')) urls.push(r.url()); });
  await openApp(page);
  await waitSynced(page);
  await expect.poll(() => urls.length).toBeGreaterThan(0);
  for (const u of urls) expect(decodeURIComponent(u)).toContain('projects/demo-resale');
});
