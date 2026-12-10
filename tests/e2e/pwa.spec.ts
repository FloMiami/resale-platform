// T11: manifest, service worker, accessibility basics, update prompt.
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { BASE, expect, openApp, sweepScreens, test } from './helpers';

test('pwa_manifest_valid', async ({ page, request }) => {
  await page.goto(BASE);
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const url = new URL(href!, BASE).href;
  const m = await (await request.get(url)).json();
  expect(m.name).toBeTruthy();
  expect(m.short_name).toBeTruthy();
  expect(m.display).toBe('standalone');
  expect(new URL(m.start_url, url).href).toBe(BASE);
  expect(new URL(m.scope, url).href).toBe(BASE);
  for (const size of ['192x192', '512x512']) {
    const icon = m.icons.find((i: { sizes: string }) => i.sizes === size);
    expect(icon, size).toBeTruthy();
    const r = await request.get(new URL(icon.src, url).href);
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type']).toContain('image/png');
  }
  expect(m.icons.some((i: { purpose?: string }) => (i.purpose ?? '').includes('maskable'))).toBe(true);
  // iOS Home Screen
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveCount(1);
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /width=device-width/);
});

async function controlled(page: import('@playwright/test').Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('sw_offline_shell', async ({ page, context }) => {
  await openApp(page);
  await controlled(page);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(BASE);
  const keys = await page.evaluate(async () => {
    const out: string[] = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url);
    return out;
  });
  expect(keys.length).toBeGreaterThan(2);
  expect(keys.every((k) => k.startsWith(BASE))).toBe(true); // never googleapis or the emulator
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Deals' })).toBeVisible();
  await expect(page.getByTestId('pending')).toHaveText('Offline');
});

test('a11y_contrast + tap_target_size on every screen', async ({ page }) => {
  test.setTimeout(90_000);
  const small: string[] = [];
  const contrast: string[] = [];
  await sweepScreens(page, async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: false });
    const r = await new AxeBuilder({ page }).withRules(['color-contrast', 'button-name', 'label', 'link-name', 'image-alt']).analyze();
    for (const v of r.violations) for (const n of v.nodes) contrast.push(`${name}: ${v.id} ${n.target.join(' ')}`);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      const els = document.querySelectorAll<HTMLElement>('button, select, input, textarea, summary, a.btn, label.btn');
      for (const el of els) {
        if (el.closest('.hidden') || el.classList.contains('hidden')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue; // not rendered
        let w = r.width, h = r.height;
        const t = (el as HTMLInputElement).type;
        if (el.tagName === 'INPUT' && (t === 'checkbox' || t === 'radio')) {
          const l = el.closest('label');
          if (l) { const lr = l.getBoundingClientRect(); w = lr.width; h = lr.height; } // the label is the target
        }
        if (w < 44 || h < 44) out.push(`${el.tagName} ${el.textContent?.trim().slice(0, 30) || el.getAttribute('name') || el.getAttribute('data-testid')} ${Math.round(w)}x${Math.round(h)}`);
      }
      return out;
    });
    small.push(...bad.map((b) => `${name}: ${b}`));
    // the profit result is large and above the fold at 360 px
    if (name === 'deal-calc') {
      const box = await page.getByTestId('expected-profit').boundingBox();
      expect(box!.y + box!.height).toBeLessThan(page.viewportSize()!.height);
    }
  });
  expect(contrast).toEqual([]);
  expect(small).toEqual([]);
});

test('update_prompt_shown', async ({ page }) => {
  await openApp(page);
  await controlled(page);
  await expect(page.getByTestId('update-prompt')).toHaveCount(0);
  const file = 'dist-test/sw.js';
  const orig = readFileSync(file, 'utf8');
  try {
    writeFileSync(file, orig.replace(/const BUILD_ID = '([^']+)'/, "const BUILD_ID = '$1-next'")); // "a new build is deployed"
    await page.reload(); // every launch checks for an update
    await expect(page.getByTestId('update-prompt')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('update-reload')).toBeVisible(); // also offered in Settings
    const nav = page.waitForEvent('framenavigated');
    await page.getByTestId('update-prompt-reload').click();
    await nav;
    await expect(page.getByTestId('update-prompt')).toHaveCount(0);
    expect(await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('shell-')))).toHaveLength(1);
  } finally {
    writeFileSync(file, orig);
  }
});
