// T13: comps, estimates and links. Prices here are synthetic test values, not market data.
import type { Page } from '@playwright/test';
import { COMP_TOS_LINE } from '../../src/domain/comp';
import { ASKING_LABEL, SOLD_LABEL } from '../../src/domain/estimate';
import { expect, openApp, test, waitSynced } from './helpers';

async function newDealWith(page: Page, more: { year?: string; hours?: string; url?: string } = {}) {
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-skid').or(page.getByTestId('type-chipper')).first().click();
  await page.locator('input[name=makeModel]').fill('Test machine');
  await page.locator('input[name=bid]').fill('10,000');
  await page.locator('details summary', { hasText: 'More details' }).click();
  if (more.year) await page.locator('input[name=year]').fill(more.year);
  if (more.hours) await page.locator('input[name=hours]').fill(more.hours);
  if (more.url) await page.locator('input[name=listingUrl]').fill(more.url);
  await page.getByTestId('save-deal').click();
  await expect(page.getByTestId('deal-title')).toBeVisible();
}
async function addComp(page: Page, c: { kind?: 'sold' | 'asking'; price: string; year?: string; hours?: string; url?: string }) {
  const f = page.getByTestId('comp-form');
  await f.locator('select[name=compKind]').selectOption(c.kind ?? 'sold');
  await f.locator('input[name=compUrl]').fill(c.url ?? 'https://www.example.com/sold/1');
  await f.locator('input[name=compDate]').fill('2026-11-01');
  await f.locator('input[name=compPrice]').fill(c.price);
  await f.locator('input[name=compYear]').fill(c.year ?? '2018');
  await f.locator('input[name=compHours]').fill(c.hours ?? '1000');
  await page.getByTestId('save-comp').click();
  await expect(f.locator('input[name=compPrice]')).toHaveValue('');
}

test('comp_label_distinct + comp_tos_line_present', async ({ page }) => {
  await openApp(page);
  await newDealWith(page);
  await page.getByTestId('tab-comps').click();
  await expect(page.getByTestId('comp-tos')).toHaveText(COMP_TOS_LINE);
  await addComp(page, { price: '20,000' });
  await addComp(page, { kind: 'asking', price: '25,000' });
  await expect(page.getByTestId('comp-sold').getByTestId('comp-kind')).toHaveText('SOLD');
  await expect(page.getByTestId('comp-asking').getByTestId('comp-kind')).toHaveText('ASKING (not a sale)');
  const cls = async (t: string) => page.getByTestId(t).getByTestId('comp-kind').getAttribute('class');
  expect(await cls('comp-sold')).not.toBe(await cls('comp-asking'));
});

test('estimate_never_silent (only on tap, never over typed prices) + estimate_asking_labeled', async ({ page }) => {
  await openApp(page);
  await newDealWith(page, { year: '2018', hours: '1000' });
  await page.getByTestId('calc-inputs').locator('input[name=high]').fill('30,000');
  await page.getByTestId('save-calc').click();
  await page.getByTestId('tab-comps').click();
  await addComp(page, { price: '20,000' });
  await addComp(page, { price: '22,000' });
  await expect(page.getByTestId('suggestion-none')).toContainText('Needs at least 3 sold comps (has 2)');
  await addComp(page, { kind: 'asking', price: '40,000' });
  await expect(page.getByTestId('suggestion-none')).toBeVisible(); // asking comps aren't used unless chosen
  await page.getByTestId('use-asking').check();
  await expect(page.getByTestId('suggestion-label')).toHaveText(ASKING_LABEL);
  await page.getByTestId('use-asking').uncheck();
  await addComp(page, { price: '24,000' });
  await expect(page.getByTestId('suggestion-label')).toHaveText(SOLD_LABEL);
  await expect(page.getByTestId('suggestion')).toContainText('Low $20,000.00 · Expected $22,000.00 · High $24,000.00');
  await page.getByTestId('tab-calc').click();
  await expect(page.getByTestId('calc-inputs').locator('input[name=expected]')).toHaveValue(''); // nothing applied silently
  await page.getByTestId('tab-comps').click();
  await page.getByTestId('apply-suggestion').click();
  await expect(page.getByRole('status').filter({ hasText: 'Filled' })).toContainText('Typed prices were kept');
  await page.getByTestId('tab-calc').click();
  const ci = page.getByTestId('calc-inputs');
  await expect(ci.locator('input[name=low]')).toHaveValue('20000.00');
  await expect(ci.locator('input[name=expected]')).toHaveValue('22000.00');
  await expect(ci.locator('input[name=high]')).toHaveValue('30,000'); // typed: never overwritten
  await expect(page.getByTestId('basis-expected')).toHaveText('sold comps');
  await expect(page.getByTestId('basis-high')).toHaveText('typed in');
});

test('comp_mismatch_warning', async ({ page }) => {
  await openApp(page);
  await newDealWith(page, { year: '2018', hours: '1000' });
  await page.getByTestId('tab-comps').click();
  await addComp(page, { price: '20,000', hours: '1,000'.replace(',', '') });
  await addComp(page, { price: '21,000', hours: '1100' });
  await addComp(page, { price: '22,000', hours: '2000' }); // 100% more hours
  await expect(page.getByTestId('mismatch')).toHaveCount(1);
  await expect(page.getByTestId('suggestion')).toContainText('2000 h');
});

test('link_rel_noopener + unsafe links refused', async ({ page }) => {
  await openApp(page);
  await newDealWith(page, { url: 'https://www.example.com/lot/42' });
  const a = page.getByTestId('open-link').first();
  await expect(a).toHaveAttribute('href', 'https://www.example.com/lot/42');
  await expect(a).toHaveAttribute('target', '_blank');
  await expect(a).toHaveAttribute('rel', 'noopener noreferrer');
  await page.getByTestId('nav-home').click();
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('bad link');
  await page.locator('input[name=bid]').fill('1');
  await page.locator('details summary', { hasText: 'More details' }).click();
  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'http://user:pw@example.com/']) {
    await page.locator('input[name=listingUrl]').fill(bad);
    await page.getByTestId('save-deal').click();
    await expect(page.getByTestId('deal-title')).toHaveCount(0);
  }
});

test('no_outbound_fetch: saving a deal or comp with a URL contacts only the app and the Firestore emulator', async ({ page, requests }) => {
  await openApp(page);
  await newDealWith(page, { url: 'https://www.example.com/lot/7' });
  await page.getByTestId('tab-comps').click();
  await addComp(page, { price: '20,000', url: 'https://www.example.net/sold/9' });
  await waitSynced(page);
  const origins = [...new Set(requests.map((r) => new URL(r.url()).origin))];
  expect(origins.sort()).toEqual(['http://127.0.0.1:4173', 'http://127.0.0.1:8080']);
});
