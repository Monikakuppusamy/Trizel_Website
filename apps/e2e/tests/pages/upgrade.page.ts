import { Page } from '@playwright/test';
import { BasePage } from './base.page';

export class UpgradePage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigateToUpgrade(accountSlug: string) {
    await this.navigate(`/home/${accountSlug}/upgrade`);
  }

  async selectDesiredRole(role: 'shipper' | 'lsp') {
    await this.page.getByRole('radio', { name: role }).click();
  }

  async fillCompanyDetails(details: {
    companyName: string;
    registrationNumber: string;
    taxId: string;
    address: string;
    contactPerson: string;
    contactEmail: string;
    contactPhone: string;
    businessDescription: string;
  }) {
    await this.fillByTestId('company-name', details.companyName);
    await this.fillByTestId('registration-number', details.registrationNumber);
    await this.fillByTestId('tax-id', details.taxId);
    await this.fillByTestId('address', details.address);
    await this.fillByTestId('contact-person', details.contactPerson);
    await this.fillByTestId('contact-email', details.contactEmail);
    await this.fillByTestId('contact-phone', details.contactPhone);
    await this.fillByTestId('business-description', details.businessDescription);
  }

  async uploadDocument(documentType: string, filePath: string) {
    const uploadSection = this.page.locator('[data-test="document-upload"]', { hasText: documentType });
    const fileInput = uploadSection.locator('input[type="file"]');
    await fileInput.setInputFiles(filePath);
  }

  async uploadMultipleDocuments(documents: Array<{ type: string; path: string }>) {
    for (const doc of documents) {
      await this.uploadDocument(doc.type, doc.path);
      // Wait for upload to complete
      await this.page.waitForTimeout(1000);
    }
  }

  async submitApplication() {
    await this.clickByTestId('submit-application');
  }

  async getValidationError(field: string): Promise<string | null> {
    const error = this.page.locator(`[data-test="${field}-error"]`);
    if (await error.isVisible()) {
      return await error.textContent();
    }
    return null;
  }

  async isDocumentUploaded(documentType: string): Promise<boolean> {
    const uploadSection = this.page.locator('[data-test="document-upload"]', { hasText: documentType });
    return await uploadSection.locator('[data-test="upload-success"]').isVisible();
  }

  async removeDocument(documentType: string) {
    const uploadSection = this.page.locator('[data-test="document-upload"]', { hasText: documentType });
    await uploadSection.getByRole('button', { name: /remove|delete/i }).click();
  }

  async getApplicationStatus(): Promise<string> {
    return await this.getElementText('[data-test="application-status"]');
  }

  async isApplicationSubmitted(): Promise<boolean> {
    return await this.isElementVisible('[data-test="application-success"]');
  }

  async getRequiredDocuments(): Promise<string[]> {
    const documents = await this.page.locator('[data-test="required-document"]').allTextContents();
    return documents;
  }

  async continueToNextStep() {
    await this.clickByTestId('continue-button');
  }

  async goBackToPreviousStep() {
    await this.clickByTestId('back-button');
  }

  async saveAsDraft() {
    await this.clickByTestId('save-draft');
  }

  async isFieldRequired(fieldName: string): Promise<boolean> {
    const field = this.page.locator(`[data-test="${fieldName}"]`);
    const required = await field.getAttribute('required');
    return required === 'true' || required === '';
  }

  async getProgressPercentage(): Promise<number> {
    const progress = await this.getElementText('[data-test="progress-percentage"]');
    return parseInt(progress.replace('%', ''), 10);
  }
}