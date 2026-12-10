// T12: quick-add and the calculator screen.
import { DISCLAIMER } from '../../src/money/calc';
import { expect, openApp, test, typeVermeerLow, VERMEER_LOW, waitSynced } from './helpers';

for (const [label, size] of [['360 px', { width: 360, height: 740 }], ['iPhone size', { width: 390, height: 844 }]] as const) {
  test(`quick_add_flow at ${label} @webkit`, async ({ page }) => {
    await page.setViewportSize(size);
    await openApp(page);
    // Typed inputs (keyboard taps not counted): make and model "Vermeer BC1000XL", bid "6900".
    let taps = 0;
    const tap = async (l: import('@playwright/test').Locator) => { taps++; await l.tap(); };
    await tap(page.getByTestId('add-deal'));
    await tap(page.getByTestId('type-chipper'));
    await tap(page.locator('input[name=makeModel]'));
    await page.keyboard.type('Vermeer BC1000XL');
    await tap(page.locator('input[name=bid]'));
    await page.keyboard.type('6900');
    await tap(page.getByTestId('save-deal'));
    await expect(page.getByTestId('deal-title')).toHaveText('Vermeer BC1000XL');
    expect(taps).toBeLessThanOrEqual(8);
    expect(taps).toBe(5);
    await expect(page.getByTestId('expected-profit')).toBeInViewport();
  });
}

test('quick_add rejects missing required fields', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('add-deal').click();
  await page.getByTestId('save-deal').click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByTestId('deal-title')).toHaveCount(0);
});

test('calc_offline: golden numbers in the UI with no network', async ({ page, context }) => {
  await openApp(page);
  await waitSynced(page);
  await context.setOffline(true);
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('Vermeer BC1000XL');
  await page.locator('input[name=bid]').fill('6,900');
  await page.getByTestId('save-deal').click();
  await typeVermeerLow(page);
  await expect(page.getByTestId('expected-profit')).toHaveText(VERMEER_LOW.profit);
  await expect(page.getByTestId('expected-roi')).toHaveText(VERMEER_LOW.roi);
  await expect(page.getByTestId('total-cost')).toHaveText(VERMEER_LOW.total);
  await expect(page.getByTestId('break-even')).toHaveText(VERMEER_LOW.breakEven);
  await page.getByTestId('save-calc').click();
  await expect(page.getByTestId('pending')).toHaveText('1 change waiting to sync');
  // invalid input is rejected with a message, not a number
  await page.getByTestId('calc-inputs').locator('input[name=apr]').fill('-1');
  await expect(page.getByTestId('expected-profit')).toHaveCount(0);
  await expect(page.getByTestId('results')).toContainText('apr');
});

test('disclaimer_present on every profit figure', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('Vermeer BC1000XL');
  await page.locator('input[name=bid]').fill('6,900');
  await page.getByTestId('save-deal').click();
  await page.getByTestId('calc-inputs').locator('input[name=low]').fill('12,000');
  await page.getByTestId('calc-inputs').locator('input[name=expected]').fill('16,499');
  await page.getByTestId('calc-inputs').locator('input[name=high]').fill('17,900');
  await expect(page.getByTestId('disclaimer')).toHaveText(DISCLAIMER);
  for (const k of ['low', 'expected', 'high']) await expect(page.getByTestId(`scenario-${k}`)).toContainText(DISCLAIMER);
  await page.getByTestId('save-calc').click();
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('deal-card')).toContainText('Expected profit');
  await expect(page.getByTestId('deal-card')).toContainText(DISCLAIMER);
});

test('prefill_labeled', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('add-deal').click();
  await page.getByTestId('type-chipper').click();
  await page.locator('input[name=makeModel]').fill('X');
  await page.locator('input[name=bid]').fill('1,000');
  await page.getByTestId('save-deal').click();
  const ci = page.getByTestId('calc-inputs');
  for (const [name, v] of [['taxRate', '10.25'], ['haulFlat', '1,750'], ['inspection', '550'], ['holdingDays', '60'], ['apr', '10']]) {
    const field = ci.locator('label.field', { has: page.locator(`input[name=${name}]`) });
    await expect(field.locator(`input[name=${name}]`)).toHaveValue(v);
    await expect(field.getByText('research default')).toBeVisible();
  }
  await ci.locator('input[name=inspection]').fill('600'); // edited: no longer labeled a default
  await expect(ci.locator('label.field', { has: page.locator('input[name=inspection]') }).getByText('research default')).toHaveCount(0);
});
