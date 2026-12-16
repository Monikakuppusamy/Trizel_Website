import { Page, BrowserContext } from '@playwright/test';
import { generateTestTOTP } from './totp';
import { MailpitHelper } from './mailpit';
import { allowSignUp, signUpPath } from '../authentication/auth.po';

export interface TestAccount {
  email: string;
  password: string;
  accountName?: string;
  accountType?: 'customer' | 'shipper' | 'lsp';
}

export const TEST_ACCOUNTS = {
  customer: {
    email: 'test@trizel.ai',
    password: 'testingpassword',
    accountName: 'Malvinscm',
    accountType: 'customer' as const,
  },
  superAdmin: {
    email: 'superadmin@trizel.ai',
    password: 'testingpassword',
  },
  shipper: {
    email: 'admin@ksheera.com',
    password: 'testingpassword',
    accountName: 'Ksheera Impex',
    accountType: 'shipper' as const,
  },
  vendor: {
    email: 'toll_admin@toll.com.au',
    password: 'testingpassword',
    accountName: 'Toll Group',
    accountType: 'customer' as const, // Vendors start as customers
  },
  lspCustomer: {
    email: 'admin@anugarments.com',
    password: 'testingpassword',
    accountName: 'Anu Garments',
    accountType: 'customer' as const,
  },
};

export class TestHelpers {
  constructor(private page: Page) {}

  /**
   * Login with TOTP
   */
  async loginWithTOTP(email: string, password: string): Promise<void> {
    await this.page.goto('/auth/sign-in');
    await this.page.fill('input[name="email"]', email);
    await this.page.fill('input[name="password"]', password);
    await this.page.click('button[type="submit"]');

    // Wait for TOTP page
    await this.page.waitForURL('/auth/verify');
    await this.page.waitForTimeout(250);

    // Wait for the MFA form to be ready
    await this.page.locator('h5:has-text("Verify your account")').waitFor();

    // Generate and enter TOTP using the same approach as admin tests
    const totp = generateTestTOTP();
    // Use the same selector as the working admin tests
    await this.page.fill('[data-input-otp]', totp);

    // Click the submit button using the data-test attribute for more reliable targeting
    await this.page.click('[data-test="submit-mfa-button"]');

    // Wait for redirect after successful TOTP
    await this.page.waitForURL(/\/home/);
  }

  /**
   * Login as super admin with TOTP and navigate to admin
   */
  async loginAsSuperAdmin(): Promise<void> {
    await this.loginWithTOTP(TEST_ACCOUNTS.superAdmin.email, TEST_ACCOUNTS.superAdmin.password);
    
    // Navigate to admin dashboard
    await this.page.goto('/admin');
    await this.page.waitForURL(/\/admin/);
  }

  /**
   * Create a new account
   */
  async createAccount(account: TestAccount): Promise<void> {
    // Sign-up is by invitation only: the page needs the token of an open invitation, and the row is deleted afterwards.
    const { token, release } = await allowSignUp(account.email);

    try {
      await this.page.goto(signUpPath(token));
      await this.page.fill('input[name="email"]', account.email);
      await this.page.fill('input[name="password"]', account.password);
      await this.page.fill('input[name="confirmPassword"]', account.password);

      if (account.accountName) {
        await this.page.fill('input[name="accountName"]', account.accountName);
      }

      await this.page.click('button[type="submit"]');

      // Handle email verification if needed
      const mailpit = new MailpitHelper(this.page);
      const verificationCode = await mailpit.getVerificationCode(account.email);

      // Enter verification code if prompted
      if (await this.page.locator('input[data-test="verification-code"]').isVisible()) {
        await this.page.fill('input[data-test="verification-code"]', verificationCode);
        await this.page.click('button[data-test="verify-email"]');
      }
    } finally {
      await release();
    }
  }

  /**
   * Accept invitation and create account
   */
  async acceptInvitationAndCreateAccount(
    invitationEmail: string,
    password: string,
    accountName?: string
  ): Promise<void> {
    const mailpit = new MailpitHelper(this.page);
    const inviteLink = await mailpit.getInvitationLink(invitationEmail);
    
    await this.page.goto(inviteLink);
    
    // Fill account creation form
    await this.page.fill('input[name="password"]', password);
    await this.page.fill('input[name="confirmPassword"]', password);
    
    if (accountName) {
      await this.page.fill('input[name="accountName"]', accountName);
    }
    
    await this.page.click('button[type="submit"]');
    await this.page.waitForURL(/\/home/);
  }

  /**
   * Navigate to account settings
   */
  async navigateToAccountSettings(accountSlug: string): Promise<void> {
    await this.page.goto(`/home/${accountSlug}/settings`);
  }

  /**
   * Switch between accounts
   */
  async switchAccount(accountName: string): Promise<void> {
    // Click account switcher
    await this.page.click('[data-test="account-switcher"]');
    
    // Select account
    await this.page.click(`[data-test="account-option"]:has-text("${accountName}")`);
    
    // Wait for navigation
    await this.page.waitForLoadState('networkidle');
  }

  /**
   * Logout
   */
  async logout(): Promise<void> {
    await this.page.click('[data-test="user-menu"]');
    await this.page.click('[data-test="logout-button"]');
    await this.page.waitForURL('/');
  }

  /**
   * Upload documents for KYC
   */
  async uploadKYCDocuments(documents: Array<{ type: string; path: string }>): Promise<void> {
    for (const doc of documents) {
      const uploadSection = this.page.locator('[data-test="document-upload"]', { 
        hasText: doc.type 
      });
      const fileInput = uploadSection.locator('input[type="file"]');
      await fileInput.setInputFiles(doc.path);
      
      // Wait for upload to complete
      await uploadSection.locator('[data-test="upload-success"]').waitFor();
    }
  }

  /**
   * Fill pricing tier selection
   */
  async selectPricingTier(tierName: string): Promise<void> {
    const tierCard = this.page.locator('[data-test="pricing-tier-card"]', {
      hasText: tierName
    });
    
    await tierCard.click();
    await this.page.click('button[data-test="select-tier"]');
  }

  /**
   * Wait for toast message
   */
  async waitForToast(message: string): Promise<void> {
    await this.page.locator(`[data-sonner-toast]:has-text("${message}")`).waitFor();
  }

  /**
   * Dismiss all toasts
   */
  async dismissToasts(): Promise<void> {
    const toasts = this.page.locator('[data-sonner-toast] button[aria-label="Close"]');
    const count = await toasts.count();
    
    for (let i = 0; i < count; i++) {
      await toasts.first().click();
      await this.page.waitForTimeout(300);
    }
  }

  /**
   * Fill form field with label
   */
  async fillFormField(label: string, value: string): Promise<void> {
    const field = this.page.locator(`label:has-text("${label}") + input, label:has-text("${label}") input`);
    await field.fill(value);
  }

  /**
   * Select dropdown option
   */
  async selectOption(label: string, value: string): Promise<void> {
    const select = this.page.locator(`label:has-text("${label}") + select, label:has-text("${label}") select`);
    await select.selectOption(value);
  }

  /**
   * Check if element exists
   */
  async elementExists(selector: string): Promise<boolean> {
    return await this.page.locator(selector).count() > 0;
  }

  /**
   * Take screenshot with timestamp
   */
  async takeScreenshot(name: string): Promise<void> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    await this.page.screenshot({ 
      path: `screenshots/${name}-${timestamp}.png`,
      fullPage: true 
    });
  }
}

/**
 * Create test account in database (for setup)
 */
export async function createTestAccount(account: TestAccount): Promise<void> {
  // This would typically use a database connection or API
  // For now, we'll assume accounts are pre-seeded
  console.log(`Test account ${account.email} should be pre-seeded`);
}

/**
 * Cleanup test data
 */
export async function cleanupTestAccount(accountPrefix: string): Promise<void> {
  // This would typically clean up test data
  console.log(`Cleaning up test data for ${accountPrefix}`);
}