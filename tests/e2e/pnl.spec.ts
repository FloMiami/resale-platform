// T15: statuses and P&L. Vermeer LOW entered as actuals (spec AC-8, golden values from AC-2).
import type { Page } from '@playwright/test';
import { allowedMoves, type Status } from '../../src/domain/status';
import { addDeal, expect, openApp, test, typeVermeerLow } from './helpers';

const movesShown = async (page: Page) =>
  (await page.getByTestId('status-moves').locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-testid')!.slice(5)))).sort();

test('status_transitions in the UI', async ({ page }) => {
  await openApp(page);
  await addDeal(page, 'Status machine', '1,000');
  await page.getByTestId('tab-status').click();
  for (const next of ['bidding', 'listed', 'passed', 'watching', 'won'] as Status[]) {
    const now = (await page.getByTestId('status-now').textContent()) as Status;
    expect(await movesShown(page)).toEqual([...allowedMoves(now)].sort());
    await page.getByTestId(`move-${next}`).click();
    await expect(page.getByTestId('status-now')).toHaveText(next);
  }
  // won: no going back to bidding or watching
  expect(await movesShown(page)).not.toContain('bidding');
  expect(await movesShown(page)).not.toContain('watching');
});

async function sell(page: Page, name: string, date: string) {
  await addDeal(page, name, '6,900');
  await page.getByTestId('tab-status').click();
  await page.getByTestId('move-sold').click();
  await page.getByTestId('confirm-sold').click();
  await expect(page.getByTestId('sold-form')).toBeVisible(); // refused: no price or date yet
  await expect(page.getByTestId('status-now')).not.toHaveText('sold');
  const f = page.getByTestId('sold-form');
  await f.locator('input[name=salePrice]').fill('16,499');
  await f.locator('input[name=saleDate]').fill(date);
  await typeVermeerLow(page);
  await page.getByTestId('confirm-sold').click();
  await expect(page.getByTestId('status-now')).toHaveText('sold');
}

test('sold_requires_actuals + Vermeer LOW realized', async ({ page }) => {
  await openApp(page);
  await sell(page, 'Vermeer BC1000XL', '2026-11-20');
  await expect(page.getByTestId('realized')).toContainText('$4,718.48');
  await expect(page.getByTestId('realized')).toContainText('40.05%');
});

test('pnl_totals with a date range (only sold deals count)', async ({ page }) => {
  await openApp(page);
  await sell(page, 'Sold in October', '2026-10-15');
  await page.getByTestId('nav-home').click();
  await sell(page, 'Sold in November', '2026-11-20');
  await addDeal(page, 'Still watching', '1,000');
  await page.getByTestId('nav-pnl').click();
  await expect(page.getByTestId('pnl-total-profit')).toHaveText('$9,436.96');
  await expect(page.getByTestId('pnl-totals')).toContainText('2 sold deals');
  await expect(page.getByTestId('pnl-table')).not.toContainText('Still watching');
  await page.locator('input[name=from]').fill('2026-11-01');
  await page.locator('input[name=to]').fill('2026-11-30');
  await expect(page.getByTestId('pnl-totals')).toContainText('1 sold deal');
  await expect(page.getByTestId('pnl-total-profit')).toHaveText('$4,718.48');
  await expect(page.getByTestId('pnl-table')).toContainText('Sold in November');
  await expect(page.getByTestId('pnl-table')).not.toContainText('Sold in October');
});
