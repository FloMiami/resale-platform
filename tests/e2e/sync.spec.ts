// T8a: the real Firestore store (emulator) between "phones" (separate browser contexts).
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newDeal } from '../../src/domain/deal';
import { isVersion } from '../../src/sync/version';
import { BASE, engine, newPhone, track, expect, LINK, openApp, rawDocs, skewClock, test, waitSynced } from './helpers';

const deal = (name: string) => newDeal('chipper', name, '1000');

async function phone(browser: Browser, skewMs = 0): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await newPhone(browser);
  const page = await ctx.newPage();
  if (skewMs) await skewClock(page, skewMs);
  await openApp(page);
  await waitSynced(page);
  return { ctx, page };
}
const nameOf = async (page: Page, id: string) => ((await engine(page).record(id))?.body as { makeModel?: string } | null)?.makeModel;

test('sync_propagates + version_format', async ({ browser }) => {
  const a = await phone(browser);
  const b = await phone(browser);
  const id = await engine(a.page).put('deal', null, deal('Morbark M12R'));
  await waitSynced(a.page);
  await expect(b.page.getByTestId('deal-card').filter({ hasText: 'Morbark M12R' })).toBeVisible();
  const docs = await rawDocs();
  expect(docs.map((d) => d.id)).toEqual([id]);
  expect(isVersion(docs[0].data.version)).toBe(true);
  expect(docs[0].data.version).toMatch(/^\d{15}-[A-Za-z0-9_-]{22}$/);
});

test('lww_newer_wins', async ({ browser }) => {
  const a = await phone(browser);
  const b = await phone(browser);
  const id = await engine(a.page).put('deal', null, deal('first'));
  await expect.poll(() => nameOf(b.page, id)).toBe('first');
  await engine(b.page).put('deal', id, deal('second (newer)'));
  await expect.poll(() => nameOf(a.page, id)).toBe('second (newer)');
  await expect.poll(() => nameOf(b.page, id)).toBe('second (newer)');
});

test('hlc_advances_past_seen: a phone with a slow clock still writes a newer version', async ({ browser }) => {
  const a = await phone(browser);
  const slow = await phone(browser, -60 * 60_000); // one hour behind
  const id = await engine(a.page).put('deal', null, deal('from A'));
  await expect.poll(() => nameOf(slow.page, id)).toBe('from A');
  await engine(slow.page).put('deal', id, deal('from slow phone'));
  await waitSynced(slow.page);
  await expect.poll(() => nameOf(a.page, id)).toBe('from slow phone');
});

test('delete_tombstone_wins_if_newer', async ({ browser }) => {
  const a = await phone(browser);
  const b = await phone(browser);
  const id = await engine(a.page).put('deal', null, deal('to delete'));
  await expect(b.page.getByTestId('deal-card')).toHaveCount(1);
  await engine(b.page).remove(id);
  await expect(a.page.getByTestId('deal-card')).toHaveCount(0);
  await waitSynced(b.page);
  const docs = await rawDocs();
  expect(docs[0].data.deleted).toBe(true); // a tombstone, never a document delete
});

test('offline_rejected_write_reconciled', async ({ browser }) => {
  const a = await phone(browser);
  const b = await phone(browser);
  const id = await engine(a.page).put('deal', null, deal('base'));
  await expect.poll(() => nameOf(b.page, id)).toBe('base');
  await waitSynced(a.page);
  await a.ctx.setOffline(true);
  await engine(a.page).put('deal', id, deal('A offline edit'));
  await expect(a.page.getByTestId('pending')).toHaveText('1 change waiting to sync');
  await engine(b.page).put('deal', id, deal('B newer edit'));
  await waitSynced(b.page);
  await a.ctx.setOffline(false);
  await expect(a.page.getByTestId('replaced')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => nameOf(a.page, id)).toBe('B newer edit');
  await a.page.getByTestId('reapply').click();
  await expect.poll(() => nameOf(b.page, id)).toBe('A offline edit');
});

test('two_tabs_offline_queue + outbox_single_tab_flush', async ({ browser }) => {
  const ctx = await newPhone(browser);
  const t1 = await ctx.newPage();
  await openApp(t1);
  await waitSynced(t1);
  const t2 = await ctx.newPage();
  await t2.goto(BASE); // same phone, second tab (the secret is already stored)
  await waitSynced(t2);
  await ctx.setOffline(true);
  await engine(t1).put('deal', null, deal('tab one'));
  await engine(t2).put('deal', null, deal('tab two'));
  await ctx.setOffline(false);
  await waitSynced(t1);
  await waitSynced(t2);
  await expect.poll(async () => (await rawDocs()).length).toBe(2);
  await expect(t1.getByTestId('deal-card')).toHaveCount(2);
  await expect(t2.getByTestId('deal-card')).toHaveCount(2);
});

test('offline_crud_then_sync', async ({ browser }) => {
  const a = await phone(browser);
  const b = await phone(browser);
  await a.ctx.setOffline(true);
  const keep = await engine(a.page).put('deal', null, deal('kept'));
  await engine(a.page).put('deal', keep, deal('kept, edited'));
  const gone = await engine(a.page).put('deal', null, deal('created then deleted'));
  await engine(a.page).remove(gone);
  await a.ctx.setOffline(false);
  await waitSynced(a.page);
  await expect(b.page.getByTestId('deal-card')).toHaveCount(1);
  await expect(b.page.getByTestId('deal-card')).toContainText('kept, edited');
});

test('future_skew_shows_clock_message (no retry loop)', async ({ browser }) => {
  const fast = await newPhone(browser);
  const page = await fast.newPage();
  await skewClock(page, 10 * 60_000);
  let writes = 0;
  page.on('request', (r) => { if (r.url().includes('127.0.0.1:8080') && r.method() === 'POST' && (r.postData() ?? '').includes('update')) writes++; });
  await openApp(page);
  await engine(page).put('deal', null, deal('from the future'));
  await expect(page.getByTestId('clock-message')).toBeVisible({ timeout: 20_000 });
  const n = writes;
  await page.waitForTimeout(5000);
  expect(writes - n).toBeLessThanOrEqual(1);
  expect((await engine(page).state()).pending).toBe(1); // kept, not dropped
  expect(await rawDocs()).toHaveLength(0);
});

test('csp_trusted_types_firestore: read, write and listen under the exact CSP with zero violations', async ({ browser }) => {
  const a = await newPhone(browser);
  const page = await a.newPage();
  await page.addInitScript(() => {
    (window as any).__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as any).__violations.push(`${e.violatedDirective} ${e.blockedURI} ${e.sample} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber}`));
  });
  const errors: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy|TrustedHTML|TrustedScript|Trusted Type/i.test(m.text())) errors.push(m.text()); });
  await openApp(page);
  await waitSynced(page);
  const b = await phone(browser);
  await engine(page).put('deal', null, deal('csp write')); // write
  await expect(b.page.getByTestId('deal-card')).toHaveCount(1);
  await engine(b.page).put('deal', null, deal('csp listen')); // listen
  await expect(page.getByTestId('deal-card')).toHaveCount(2);
  await page.reload(); // read (launch)
  await expect(page.getByTestId('deal-card')).toHaveCount(2);
  expect(await page.evaluate(() => (window as any).__violations)).toEqual([]);
  expect(errors).toEqual([]);
});

// ---- restarts with a real persistent profile (IndexedDB, SDK queue and outbox survive) ----
async function persistent(dir: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = track(await chromium.launchPersistentContext(dir, { viewport: { width: 360, height: 780 } }));
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  return { ctx, page };
}

test('outbox_offline_edit_close_reopen + outbox_equal_version_is_success', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'phoneA-'));
  try {
    let a = await persistent(dir);
    await a.page.goto(LINK);
    await waitSynced(a.page);
    await a.ctx.setOffline(true);
    await engine(a.page).put('deal', null, deal('offline then closed'));
    await expect(a.page.getByTestId('pending')).toHaveText('1 change waiting to sync');
    await a.ctx.close();
    expect(await rawDocs()).toHaveLength(0);
    a = await persistent(dir);
    await a.page.goto(BASE);
    await waitSynced(a.page);
    await expect.poll(async () => (await rawDocs()).length).toBe(1);
    expect((await engine(a.page).state()).pending).toBe(0);
    await a.ctx.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('outbox_rejected_after_restart', async ({ browser }) => {
  const dir = mkdtempSync(join(tmpdir(), 'phoneA-'));
  try {
    let a = await persistent(dir);
    await a.page.goto(LINK);
    await waitSynced(a.page);
    const id = await engine(a.page).put('deal', null, deal('base'));
    await waitSynced(a.page);
    await a.ctx.setOffline(true);
    await engine(a.page).put('deal', id, deal('A offline'));
    await a.ctx.close();
    const b = await phone(browser);
    await expect.poll(() => nameOf(b.page, id)).toBe('base');
    await engine(b.page).put('deal', id, deal('B newer'));
    await waitSynced(b.page);
    a = await persistent(dir);
    await a.page.goto(BASE);
    await expect(a.page.getByTestId('replaced')).toBeVisible({ timeout: 20_000 });
    await expect(a.page.getByTestId('replaced')).toContainText('A offline'); // nothing dropped
    expect(await nameOf(a.page, id)).toBe('B newer');
    await a.ctx.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('deployed_sync_smoke script works (run here against the emulator test build)', async () => {
  test.setTimeout(120_000);
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('node', ['scripts/deployed_sync_smoke.mjs'], { env: { ...process.env, VAULT_LINK: LINK, SMOKE_ALLOW_LOCAL: '1' }, encoding: 'utf8', timeout: 110_000 });
  expect(r.stdout + r.stderr).not.toContain(LINK.split('#k=')[1]); // never prints the link
  expect(r.stdout).toContain('Sync works on the live site');
  expect(r.status).toBe(0);
  const bad = spawnSync('node', ['scripts/deployed_sync_smoke.mjs'], { env: { ...process.env, VAULT_LINK: 'https://example.com/#k=x' }, encoding: 'utf8' });
  expect(bad.status).toBe(2);
});
