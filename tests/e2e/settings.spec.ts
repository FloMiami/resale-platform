// T16: settings: link, QR (decoded on the device), notes, export entry points, update prompt.
import { NOTES } from '../../src/ui/screens/Settings';
import { BASE, expect, LINK, newPhone, openApp, SECRET, test } from './helpers';
import V from '../../src/crypto/vectors.json' with { type: 'json' };

test('qr_roundtrip: show on phone A, scan a photo of it on phone B, same vault', async ({ page, browser }) => {
  await openApp(page);
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('show-qr').click();
  const png = await page.getByTestId('qr-canvas').screenshot();
  const bc = await newPhone(browser);
  const b = await bc.newPage();
  const net: string[] = [];
  b.on('request', (r) => net.push(r.url()));
  await b.goto(BASE);
  await b.getByTestId('welcome-scan').click();
  await b.getByTestId('qr-file').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: png });
  await expect(b.getByRole('heading', { name: 'Deals' })).toBeVisible();
  expect(await b.evaluate(() => localStorage.getItem('vault.secret'))).toBe(SECRET);
  await b.getByTestId('nav-settings').click();
  await expect(b.getByTestId('vault-hash')).toHaveText(V.vault_hash_upper);
  expect(net.some((u) => u.includes(SECRET))).toBe(false); // decoded on the device, never sent
});

test('copy link, notes and vault hash', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await expect(page.getByTestId('eviction-note')).toBeVisible(); // Safari eviction note, shown once
  await page.getByTestId('eviction-note').getByRole('button', { name: 'Got it' }).click();
  await page.reload();
  await expect(page.getByTestId('pending')).toBeVisible();
  await expect(page.getByTestId('eviction-note')).toHaveCount(0);
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('copy-link').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK);
  await expect(page.getByTestId('settings-msg')).toContainText(NOTES.clipboard);
  await expect(page.getByText(NOTES.homeScreen)).toBeVisible();
  await expect(page.getByTestId('vault-hash')).toHaveText(V.vault_hash_upper);
});

test('first_run_forces_copy_confirm (settings entry: a fresh phone has no vault until confirmed)', async ({ page }) => {
  await page.goto(BASE);
  await page.getByTestId('start-vault').click();
  await expect(page.getByTestId('new-confirm')).toBeDisabled();
  await page.reload(); // the pending vault survives a reload but is still not open
  await expect(page.getByTestId('new-confirm')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('vault.secret'))).toBeNull();
});
