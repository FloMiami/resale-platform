#!/usr/bin/env node
// deployed_sync_smoke (plan T19, runbook step 7). Founder-only, after the Firebase deploy steps.
// Two separate browser profiles ("phones") open the live app with your vault link. Phone A adds a
// clearly named test deal, phone B must see it within 30 s, then A deletes it (a tombstone).
// The link is read from the VAULT_LINK environment variable and is never printed or written.
//
//   VAULT_LINK='https://flomiami.github.io/resale-platform/#k=…' node scripts/deployed_sync_smoke.mjs
//
// Exit 0 = sync works end to end on the live site. Run it again after any API-key change.
import { chromium } from '@playwright/test';

const link = process.env.VAULT_LINK ?? '';
// SMOKE_ALLOW_LOCAL=1 is only for the repo's own e2e test of this script (emulator test build).
const live = /^https:\/\/flomiami\.github\.io\/resale-platform\/#k=[A-Za-z0-9_-]{43}$/;
const local = /^http:\/\/127\.0\.0\.1:4173\/resale-platform\/#k=[A-Za-z0-9_-]{43}$/;
if (!live.test(link) && !(process.env.SMOKE_ALLOW_LOCAL === '1' && local.test(link))) {
  console.error('Set VAULT_LINK to your full vault link (https://flomiami.github.io/resale-platform/#k=…).');
  process.exit(2);
}
const name = `SMOKE TEST ${new Date().toISOString()} (safe to ignore)`;
const browser = await chromium.launch();
let ok = false;
try {
  const phone = async () => { const c = await browser.newContext(); const p = await c.newPage(); await p.goto(link); return p; };
  const a = await phone();
  if (await a.getByTestId('not-configured').isVisible({ timeout: 5000 }).catch(() => false)) {
    throw new Error('The live site says sync is not set up: src/config/firebase.ts has no production config yet.');
  }
  await a.getByTestId('add-deal').click();
  await a.getByTestId('type-other').click();
  await a.locator('input[name=makeModel]').fill(name);
  await a.locator('input[name=bid]').fill('1');
  await a.getByTestId('save-deal').click();
  await a.getByTestId('pending').filter({ hasText: 'All synced' }).waitFor({ timeout: 30_000 });
  const b = await phone();
  await b.getByTestId('deal-card').filter({ hasText: name }).waitFor({ timeout: 30_000 });
  console.log('OK: phone B sees the test deal phone A added.');
  await a.locator('summary', { hasText: 'Delete this deal' }).click();
  await a.getByRole('button', { name: 'Delete deal' }).click();
  await b.getByTestId('deal-card').filter({ hasText: name }).waitFor({ state: 'detached', timeout: 30_000 });
  console.log('OK: the delete reached phone B too. Sync works on the live site.');
  ok = true;
} catch (e) {
  console.error('FAILED:', e instanceof Error ? e.message.split('\n')[0] : e);
  console.error('Check runbook steps 2 to 5 (config, API key referrer, rules with your vault hash).');
} finally {
  await browser.close();
}
process.exit(ok ? 0 : 1);
