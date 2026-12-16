import { Locator, Page, expect } from '@playwright/test';

/**
 * Page object for the rate-comparison currency selector + rate-mode feature.
 *
 * Uses accessible selectors only (roles, labels, button text, aria-pressed) —
 * no production `data-test` hooks. The control strip (currency select +
 * upload-time/current toggle) renders on BOTH the compare/results page and the
 * compare dashboard, so the same helpers drive both surfaces.
 */
export class RateComparisonPage {
  constructor(private readonly page: Page) {}

  async gotoCompare(accountSlug: string) {
    await this.page.goto(`/home/${accountSlug}/rate-cards/compare`);
  }

  /** The control strip = the block with the "Compare in" label and the rate-mode toggle. */
  controlStrip(): Locator {
    return this.page
      .locator('div')
      .filter({ hasText: 'Compare in' })
      .filter({ has: this.page.getByRole('button', { name: 'Current Rates' }) })
      .last();
  }

  currencySelect(): Locator {
    return this.controlStrip().getByRole('combobox');
  }

  modeButton(mode: 'stored' | 'live'): Locator {
    return this.page.getByRole('button', {
      name: mode === 'stored' ? 'Upload Time Rates' : 'Current Rates',
      exact: true,
    });
  }

  /** Amounts converted to the active currency render as "<CODE> <number>". */
  amountWithCurrency(code: string): Locator {
    return this.page.getByText(new RegExp(`${code}\\s[\\d,]+`)).first();
  }

  baseCurrencyLabel(): Locator {
    return this.page.getByText(/Base:/).first();
  }

  async waitForLoaded() {
    await expect(this.currencySelect()).toBeVisible({ timeout: 30_000 });
  }

  /** Pick a comparison currency from the (Radix) select by its code. */
  async selectCurrency(code: string) {
    await this.currencySelect().click();
    await this.page
      .getByRole('option', { name: new RegExp(`^${code}\\b`) })
      .click();
  }

  async setMode(mode: 'stored' | 'live') {
    await this.modeButton(mode).click();
  }

  /** "Select Comparable" only appears when comparable (multi-vendor) lanes exist. */
  selectComparableButton(): Locator {
    return this.page.getByRole('button', { name: 'Select Comparable' });
  }

  /** Select all comparable lanes and open the comparison dashboard. */
  async openDashboardForComparableLanes() {
    await this.selectComparableButton().click();
    await this.page.getByRole('button', { name: /Compare Selected/ }).click();
    await this.page.waitForURL('**/rate-cards/compare/dashboard**');
    await this.waitForLoaded();
  }
}
