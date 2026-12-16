import { Page, Locator } from '@playwright/test';

export abstract class BasePage {
  protected page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async navigate(path: string) {
    await this.page.goto(path);
  }

  async waitForPageLoad() {
    await this.page.waitForLoadState('networkidle');
  }

  async getByTestId(testId: string): Promise<Locator> {
    return this.page.locator(`[data-test="${testId}"]`);
  }

  async clickByTestId(testId: string) {
    await this.getByTestId(testId).click();
  }

  async fillByTestId(testId: string, value: string) {
    await this.getByTestId(testId).fill(value);
  }

  async selectByTestId(testId: string, value: string) {
    await this.getByTestId(testId).selectOption(value);
  }

  async waitForToast(message: string) {
    await this.page.getByText(message).waitFor({ state: 'visible' });
  }

  async dismissToast() {
    const toast = this.page.locator('[data-sonner-toast]');
    if (await toast.isVisible()) {
      await toast.locator('button').click();
    }
  }

  async takeScreenshot(name: string) {
    await this.page.screenshot({ path: `screenshots/${name}.png` });
  }

  async waitForURL(pattern: string | RegExp) {
    await this.page.waitForURL(pattern);
  }

  async getPageTitle(): Promise<string> {
    return await this.page.title();
  }

  async isElementVisible(selector: string): Promise<boolean> {
    return await this.page.locator(selector).isVisible();
  }

  async waitForElement(selector: string, options?: { timeout?: number }) {
    await this.page.locator(selector).waitFor({ state: 'visible', ...options });
  }

  async scrollToElement(selector: string) {
    await this.page.locator(selector).scrollIntoViewIfNeeded();
  }

  async uploadFile(selector: string, filePath: string) {
    await this.page.setInputFiles(selector, filePath);
  }

  async clearAndType(selector: string, text: string) {
    const element = this.page.locator(selector);
    await element.clear();
    await element.type(text);
  }

  async getElementText(selector: string): Promise<string> {
    return await this.page.locator(selector).textContent() || '';
  }

  async getElementCount(selector: string): Promise<number> {
    return await this.page.locator(selector).count();
  }

  async waitForResponse(url: string | RegExp) {
    return await this.page.waitForResponse(url);
  }

  async reload() {
    await this.page.reload();
  }

  async goBack() {
    await this.page.goBack();
  }

  async pressKey(key: string) {
    await this.page.keyboard.press(key);
  }
}