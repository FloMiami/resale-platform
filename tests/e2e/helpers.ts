import { expect, test as base, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';
import V from '../../src/crypto/vectors.json' with { type: 'json' };

export const BASE = 'http://127.0.0.1:4173/resale-platform/';
export const EMU = 'http://127.0.0.1:8080';
/** TEST-ONLY vault (public vector secret; its hash is allowed only in the emulator). */
export const SECRET = V.secret;
export const LINK = BASE + '#k=' + SECRET;

export async function clearServer() {
  const r = await fetch(`${EMU}/emulator/v1/projects/demo-resale/databases/(default)/documents`, { method: 'DELETE' });
  if (!r.ok) throw new Error('could not clear emulator: ' + r.status);
}

/** Server documents of the test vault, read through the emulator's REST API (no rules: admin view). */
export async function serverDocs(): Promise<{ id: string; fields: Record<string, unknown> }[]> {
  const r = await fetch(`${EMU}/v1/projects/demo-resale/databases/(default)/documents/v/${V.vault_id}/r?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j = (await r.json()) as { documents?: { name: string; fields: Record<string, unknown> }[] };
  return (j.documents ?? []).map((d) => ({ id: d.name.split('/').pop()!, fields: d.fields }));
}

// Extra "phones" a test opens; closed after it so none keeps syncing into the next test.
const opened: BrowserContext[] = [];
export async function newPhone(browser: Browser): Promise<BrowserContext> {
  const c = await browser.newContext();
  opened.push(c);
  return c;
}
export function track(c: BrowserContext) { opened.push(c); return c; }

// Auto fixtures, not hooks: a hook declared in this shared module attaches only to the first spec
// file that imports it, so other files ran without a clean server.
export const test = base.extend<{ requests: Request[]; isolate: void }>({
  isolate: [async ({}, use) => {
    await clearServer();
    await use();
    await Promise.all(opened.splice(0).map((c) => c.close().catch(() => undefined)));
    if (rulesChanged) { await allowHashes([]); rulesChanged = false; }
  }, { auto: true }],
  requests: async ({ page }, use) => {
    const reqs: Request[] = [];
    page.on('request', (r) => reqs.push(r));
    await use(reqs);
  },
});
export { expect };

export async function openApp(page: Page, link = LINK) {
  await page.goto(link);
  await expect(page.getByTestId('pending')).toBeVisible();
}

export async function waitSynced(page: Page) {
  // The DOM renders asynchronously after a put, so check the engine itself, then the indicator.
  await expect.poll(() => page.evaluate(() => { const s = (window as any).__engine?.getState(); return !!s && s.pending === 0 && !s.sdkPending; }), { timeout: 20_000 }).toBe(true);
  await expect(page.getByTestId('pending')).toHaveText(/All synced/, { timeout: 20_000 });
}

/** Quick-add through the UI, returning after the deal screen opens. */
export async function addDeal(page: Page, makeModel = 'Vermeer BC1000XL', bid = '6,900', type = 'chipper') {
  await page.getByTestId('nav-home').click();
  await page.getByTestId('add-deal').click();
  await page.getByTestId(`type-${type}`).click();
  await page.locator('input[name=makeModel]').fill(makeModel);
  await page.locator('input[name=bid]').fill(bid);
  await page.getByTestId('save-deal').click();
  await expect(page.getByTestId('deal-title')).toHaveText(makeModel);
}

// ---------- server-side helpers (emulator admin, rules bypassed; test vault only) ----------
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { PROJECT, rulesWith } from '../rules/helpers';
import { encryptRecord } from '../../src/crypto/record';
import { deriveEncKey, deriveVaultId } from '../../src/crypto/hkdf';
import { fromB64url } from '../../src/crypto/b64';
import type { PlainRecord } from '../../src/domain/schema';

let env: RulesTestEnvironment | null = null;
async function admin(): Promise<RulesTestEnvironment> {
  env ??= await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: rulesWith([V.vault_hash_upper]), host: '127.0.0.1', port: 8080 } });
  return env;
}
/** Re-loads the rules with extra allowed hashes (the vault-enable step of runbook (a), emulator only). */
let rulesChanged = false;
export async function allowHashes(extra: string[], keepTestVault = true) {
  rulesChanged = extra.length > 0 || !keepTestVault;
  const r = await fetch(`${EMU}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT',
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rulesWith(keepTestVault ? [V.vault_hash_upper, ...extra] : extra) }] } }),
  });
  if (!r.ok) throw new Error('rules load failed ' + r.status);
}
export async function testCtx() {
  const s = fromB64url(V.secret)!;
  return { key: await deriveEncKey(s), vaultId: await deriveVaultId(s) };
}
/** Writes encrypted records straight into the emulator (bypassing rules), e.g. a "newer app" record. */
export async function seed(recs: PlainRecord[]) {
  const ctx = await testCtx();
  const wires = await Promise.all(recs.map(async (r) => ({ id: r.id, w: await encryptRecord(ctx, r) })));
  await (await admin()).withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (let i = 0; i < wires.length; i += 400) {
      const b = db.batch();
      for (const { id, w } of wires.slice(i, i + 400)) b.set(db.collection('v').doc(ctx.vaultId).collection('r').doc(id), w);
      await b.commit();
    }
  });
}
export async function rawDocs(): Promise<{ id: string; data: Record<string, unknown> }[]> {
  const ctx = await testCtx();
  let out: { id: string; data: Record<string, unknown> }[] = [];
  await (await admin()).withSecurityRulesDisabled(async (c) => {
    const s = await c.firestore().collection('v').doc(ctx.vaultId).collection('r').get();
    out = s.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
  });
  return out;
}
/** Shifts this page's Date.now by `ms` before any app code runs (a phone with a wrong clock). */
export async function skewClock(page: Page, ms: number) {
  await page.addInitScript((d) => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + d;
  }, ms);
}
export function engine(page: Page) {
  return {
    put: (kind: string, id: string | null, body: unknown) => page.evaluate(([k, i, b]) => (window as any).__engine.put(k, i, b), [kind, id, body] as const) as Promise<string>,
    remove: (id: string) => page.evaluate((i) => (window as any).__engine.remove(i), id),
    record: (id: string) => page.evaluate((i) => { const r = (window as any).__engine.getState().records.get(i); return r ? JSON.parse(JSON.stringify(r)) : null; }, id) as Promise<PlainRecord | null>,
    state: () => page.evaluate(() => { const s = (window as any).__engine.getState(); return { pending: s.pending, status: s.status, replaced: s.replaced.length, unsynced: s.unsynced.length, count: s.records.size }; }),
  };
}

/** Visits every screen with content on it (a deal with a listing link and a comp), calling `at` on each. */
export async function sweepScreens(page: Page, at: (name: string) => Promise<void>) {
  await page.goto(BASE);
  await expect(page.getByTestId('start-vault')).toBeVisible();
  await at('welcome');
  await page.goto('about:blank'); // a fragment-only change would not reload the app
  await openApp(page);
  await at('home-empty');
  await page.getByTestId('add-deal').click();
  await page.locator('details summary', { hasText: 'More details' }).click();
  await at('add');
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('Vermeer BC1000XL');
  await page.locator('input[name=bid]').fill('6,900');
  await page.locator('input[name=listingUrl]').fill('https://www.example.com/lot/1');
  await page.getByTestId('save-deal').click();
  await expect(page.getByTestId('deal-title')).toBeVisible();
  await at('deal-calc');
  await page.getByTestId('tab-comps').click();
  await at('deal-comps');
  await page.getByTestId('tab-check').click();
  await at('deal-check');
  await page.getByTestId('tab-status').click();
  await at('deal-status');
  await page.getByTestId('nav-home').click();
  await at('home');
  await page.getByTestId('nav-pnl').click();
  await at('pnl');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('show-qr').click();
  await at('settings');
}

/** Types the AC-2 Vermeer LOW golden example into the open deal's calculator (expected price 16,499). */
export async function typeVermeerLow(page: Page) {
  const ci = page.getByTestId('calc-inputs');
  await ci.locator('input[name=hammer]').fill('6,900');
  await ci.locator('select[name=taxMode]').selectOption('exempt');
  await ci.locator('input[name=haulFlat]').fill('1,750');
  await ci.locator('input[name=inspection]').fill('550');
  await ci.getByRole('button', { name: 'Add a line' }).click();
  const recon = ci.locator('.card', { hasText: 'Reconditioning' });
  await recon.getByLabel('Item').fill('paint and parts');
  await recon.getByLabel('$').fill('1,700');
  await ci.locator('input[name=holdingDays]').fill('60');
  await ci.locator('input[name=apr]').fill('10');
  await ci.locator('input[name=expected]').fill('16,499');
}
/** AC-2 Vermeer LOW at 16,499 (tests/fixtures/golden.json). */
export const VERMEER_LOW = { profit: '$4,718.48', roi: '40.05%', total: '$11,780.52', breakEven: '$11,780.52' };
