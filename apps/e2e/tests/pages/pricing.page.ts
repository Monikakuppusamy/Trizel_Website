import { Page } from '@playwright/test';
import { BasePage } from './base.page';

export class PricingPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigateToPricing() {
    await this.navigate('/pricing');
  }

  async selectBillingPeriod(period: 'monthly' | 'yearly') {
    await this.page.getByRole('button', { name: period, exact: true }).click();
  }

  async getPricingCardCount(): Promise<number> {
    return await this.getElementCount('[data-test="pricing-card"]');
  }

  async selectPricingTier(tierName: string) {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    await card.getByRole('button', { name: /get started|start|select/i }).click();
  }

  async getPrice(tierName: string): Promise<string> {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    return await card.locator('.text-4xl').textContent() || '';
  }

  async getSavingsAmount(tierName: string): Promise<string | null> {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    const savings = card.locator('text=/save/i');
    if (await savings.isVisible()) {
      return await savings.textContent();
    }
    return null;
  }

  async getFeatures(tierName: string): Promise<string[]> {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    const features = await card.locator('li').allTextContents();
    return features;
  }

  async isRecommendedBadgeVisible(tierName: string): Promise<boolean> {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    return await card.getByText('Recommended').isVisible();
  }

  async isMostPopularBadgeVisible(tierName: string): Promise<boolean> {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    return await card.getByText('Most Popular').isVisible();
  }

  async contactSales(tierName: string) {
    const card = this.page.locator('[data-test="pricing-card"]', { hasText: tierName });
    await card.getByRole('button', { name: /contact sales/i }).click();
  }

  async filterByRole(role: 'customer' | 'shipper' | 'lsp') {
    // If role filter is implemented
    const filterButton = this.page.getByRole('button', { name: /filter/i });
    if (await filterButton.isVisible()) {
      await filterButton.click();
      await this.page.getByRole('checkbox', { name: role }).click();
      await this.page.getByRole('button', { name: /apply/i }).click();
    }
  }

  async getTierNames(): Promise<string[]> {
    const cards = await this.page.locator('[data-test="pricing-card"] h3').allTextContents();
    return cards;
  }

  async isEnterpriseOptionAvailable(): Promise<boolean> {
    return await this.page.getByText(/enterprise|custom/i).isVisible();
  }
}