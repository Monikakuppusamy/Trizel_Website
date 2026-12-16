import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';
import path from 'path';

test.describe('Customer Creates Shipper Account and Gets Approved', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('Customer upgrades to shipper account with pricing tier', async ({ page }) => {
    // Step 1: Login as customer (Anu Garments)
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Step 2: Navigate to upgrade page
    await page.click('[data-test="account-menu"]');
    await page.click('[data-test="upgrade-account"]');
    
    // Should see upgrade options
    await expect(page.getByText('Upgrade Your Account')).toBeVisible();
    await expect(page.getByText('Become a Shipper')).toBeVisible();
    
    // Step 3: Select shipper upgrade
    await page.click('[data-test="upgrade-to-shipper"]');
    
    // Fill shipper application form
    await helpers.fillFormField('Company Legal Name', 'Anu Garments Private Limited');
    await helpers.fillFormField('Registration Number', 'CIN-U17110DL2010PTC123456');
    await helpers.fillFormField('Tax Registration', 'GSTIN-07AAACA1234A1Z5');
    await helpers.fillFormField('Import/Export Code', 'IEC-0310123456');
    
    // Business details
    await helpers.fillFormField('Headquarters Address', '123 Textile Park, Sector 63, Noida, UP 201301, India');
    await helpers.fillFormField('Primary Contact', 'Anu Sharma');
    await helpers.fillFormField('Contact Email', 'anu.sharma@anugarments.com');
    await helpers.fillFormField('Contact Phone', '+91-11-2345-6789');
    
    // Business profile
    await page.fill(
      'textarea[name="businessProfile"]',
      `Anu Garments is a leading manufacturer and exporter of ready-made garments, 
      specializing in women's ethnic wear and contemporary fashion. With over 15 years 
      in the industry, we export to major retailers in the US, UK, and EU markets. 
      Our annual export volume exceeds $10 million with regular shipments to over 
      20 countries worldwide.`
    );
    
    // Export/Import details
    await helpers.fillFormField('Annual Export Volume', '10000000');
    await helpers.selectOption('Primary Export Markets', 'North America');
    await page.click('[data-test="add-export-market"]');
    await helpers.selectOption('Additional Markets', 'Europe');
    await page.click('[data-test="add-export-market"]');
    await helpers.selectOption('Additional Markets', 'Middle East');
    
    // Product categories
    await page.check('[data-test="product-category-textiles"]');
    await page.check('[data-test="product-category-apparel"]');
    await page.check('[data-test="product-category-accessories"]');
    
    // Shipping requirements
    await helpers.fillFormField('Monthly Shipments', '50-100');
    await page.check('[data-test="shipping-ocean-fcl"]');
    await page.check('[data-test="shipping-ocean-lcl"]');
    await page.check('[data-test="shipping-air-freight"]');
    
    // Preferred ports
    await page.click('[data-test="add-port"]');
    await helpers.selectOption('Origin Port', 'INMAA'); // Chennai
    await page.click('[data-test="add-port"]');
    await helpers.selectOption('Origin Port', 'INNSA'); // JNPT Mumbai
    
    // Step 4: Select pricing tier
    await page.click('[data-test="select-pricing-plan"]');
    
    // View available shipper pricing tiers
    await expect(page.getByText('Shipper Basic')).toBeVisible();
    await expect(page.getByText('Shipper Growth')).toBeVisible();
    await expect(page.getByText('Shipper Enterprise')).toBeVisible();
    
    // Select Growth tier
    const growthTier = page.locator('[data-test="pricing-tier-shipper-growth"]');
    await expect(growthTier.getByText('$299/month')).toBeVisible();
    await expect(growthTier.getByText('Up to 500 shipments/month')).toBeVisible();
    await expect(growthTier.getByText('10 team members')).toBeVisible();
    await expect(growthTier.getByText('Advanced analytics')).toBeVisible();
    await expect(growthTier.getByText('API access')).toBeVisible();
    
    await growthTier.click();
    await page.click('[data-test="confirm-tier-selection"]');
    
    // Step 5: Upload required documents
    const documentsPath = path.join(__dirname, 'fixtures');
    
    await helpers.uploadKYCDocuments([
      { type: 'Business Registration Certificate', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Tax Registration (GST)', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Import Export Code (IEC)', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'PAN Card', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Bank Details', path: path.join(documentsPath, 'test-document.pdf') },
      { type: 'Latest Financial Statements', path: path.join(documentsPath, 'test-document.pdf') },
    ]);
    
    // Additional compliance documents
    await page.click('[data-test="add-compliance-doc"]');
    await helpers.fillFormField('Document Type', 'ISO Certificate');
    await helpers.fillFormField('Document Number', 'ISO-9001-2015-ANU');
    await helpers.fillFormField('Valid Until', '2025-12-31');
    await page.setInputFiles('[data-test="compliance-file"]', path.join(documentsPath, 'test-document.pdf'));
    
    // Bank account details for settlements
    await page.click('[data-test="add-bank-account"]');
    await helpers.fillFormField('Bank Name', 'State Bank of India');
    await helpers.fillFormField('Account Number', '1234567890');
    await helpers.fillFormField('IFSC Code', 'SBIN0001234');
    await helpers.fillFormField('SWIFT Code', 'SBININBB123');
    await helpers.fillFormField('Account Name', 'Anu Garments Private Limited');
    
    // Step 6: Review and submit application
    await page.click('[data-test="review-application"]');
    
    // Review summary
    await expect(page.getByText('Application Summary')).toBeVisible();
    await expect(page.getByText('Anu Garments Private Limited')).toBeVisible();
    await expect(page.getByText('Shipper Growth - $299/month')).toBeVisible();
    await expect(page.getByText('6 documents uploaded')).toBeVisible();
    await expect(page.getByText('Bank account configured')).toBeVisible();
    
    // Declaration
    await page.check('[data-test="declare-information-accurate"]');
    await page.check('[data-test="agree-shipper-terms"]');
    await page.check('[data-test="agree-billing-terms"]');
    
    // Submit application
    await page.click('[data-test="submit-shipper-application"]');
    
    // Confirm submission
    await page.fill('[data-test="confirm-input"]', 'SUBMIT');
    await page.click('[data-test="confirm-submit"]');
    
    await helpers.waitForToast('Shipper application submitted successfully');
    
    // Should see pending status
    await expect(page.getByText('Application Status: Under Review')).toBeVisible();
    await expect(page.getByText('Your shipper account application is being reviewed')).toBeVisible();
    
    // Email notification to admin
    const adminNotification = await mailpit.waitForEmail(
      TEST_ACCOUNTS.superAdmin.email,
      'New Shipper Application - Anu Garments'
    );
    
    expect(adminNotification).toBeTruthy();
    expect(adminNotification.body).toContain('Anu Garments');
    expect(adminNotification.body).toContain('customer to shipper upgrade');
  });

  // TRZ-528: the review screen's selectors are not on either admin screen any more. Marked fixme until the spec is
  // rewritten against admin/account-applications (code-owner review on #667).
  test.fixme('Super admin reviews and approves shipper application', async ({ page }) => {
    // Login as super admin
    await helpers.loginWithTOTP(TEST_ACCOUNTS.superAdmin.email, TEST_ACCOUNTS.superAdmin.password);
    
    // Navigate to pending applications
    await page.goto('/admin/account-applications');
    await page.click('[data-test="filter-shipper-applications"]');
    
    // Find Anu Garments application
    const application = page.locator('[data-test="application-row"]', {
      hasText: 'Anu Garments'
    });
    
    await expect(application).toBeVisible();
    await expect(application.getByText('Pending Review')).toBeVisible();
    await expect(application.getByText('Customer → Shipper')).toBeVisible();
    
    // Click to review
    await application.getByRole('button', { name: 'Review' }).click();
    
    // Review application details
    await expect(page.getByText('Shipper Application Review')).toBeVisible();
    
    // Check company details
    await expect(page.getByText('Anu Garments Private Limited')).toBeVisible();
    await expect(page.getByText('CIN-U17110DL2010PTC123456')).toBeVisible();
    await expect(page.getByText('$10M annual export volume')).toBeVisible();
    
    // Review documents
    await page.click('[data-test="documents-tab"]');
    const documents = [
      'Business Registration', 
      'Tax Registration', 
      'Import Export Code',
      'Financial Statements'
    ];
    
    for (const doc of documents) {
      const docRow = page.locator('[data-test="document-row"]', { hasText: doc });
      await expect(docRow).toBeVisible();
      await expect(docRow.getByText('Verified')).toBeVisible();
    }
    
    // Check existing relationship
    await page.click('[data-test="relationships-tab"]');
    await expect(page.getByText('Existing Customer of')).toBeVisible();
    await expect(page.getByText('Toll Group (LSP)')).toBeVisible();
    await expect(page.getByText('Active relationship since')).toBeVisible();
    
    // Check pricing tier selection
    await page.click('[data-test="billing-tab"]');
    await expect(page.getByText('Shipper Growth')).toBeVisible();
    await expect(page.getByText('$299/month')).toBeVisible();
    await expect(page.getByText('500 shipments/month')).toBeVisible();
    
    // Verification checks
    await page.click('[data-test="verification-tab"]');
    
    // Run automated checks
    await page.click('[data-test="run-verification-checks"]');
    
    // Wait for checks to complete
    await page.waitForSelector('[data-test="verification-complete"]');
    
    const verificationItems = [
      'Business Registration: Valid',
      'Tax Registration: Active',
      'IEC Status: Valid',
      'Bank Account: Verified',
      'Credit Check: Passed',
      'Compliance Status: Clear'
    ];
    
    for (const item of verificationItems) {
      await expect(page.getByText(item)).toBeVisible();
    }
    
    // Add approval notes
    await page.click('[data-test="approval-tab"]');
    await page.fill(
      'textarea[name="approvalNotes"]',
      `Application reviewed and approved. Anu Garments has demonstrated strong export credentials 
      with established business operations. Existing customer relationship with Toll Group LSP 
      provides additional confidence. All documents verified and compliance checks passed.`
    );
    
    // Set special conditions
    await page.click('[data-test="add-condition"]');
    await helpers.fillFormField('Condition', 'Maintain minimum monthly shipment volume of 25 for first 3 months');
    
    // Approve application
    await page.click('[data-test="approve-application"]');
    
    // Confirm approval
    await page.fill('[data-test="confirm-input"]', 'APPROVE');
    await page.click('[data-test="confirm-approve"]');
    
    await helpers.waitForToast('Shipper application approved');
    
    // Verify email sent to customer
    const approvalEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.lspCustomer.email,
      'Shipper Account Approved'
    );
    
    expect(approvalEmail).toBeTruthy();
    expect(approvalEmail.body).toContain('Congratulations');
    expect(approvalEmail.body).toContain('shipper account is now active');
    expect(approvalEmail.body).toContain('Shipper Growth plan');
  });

  test('Customer can now access shipper features', async ({ page }) => {
    // Login as customer (now also shipper)
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Should see account type selector
    await expect(page.getByText('Select Account Context')).toBeVisible();
    await expect(page.getByText('Continue as Customer')).toBeVisible();
    await expect(page.getByText('Continue as Shipper')).toBeVisible();
    
    // Select shipper context
    await page.click('[data-test="continue-as-shipper"]');
    
    // Should see shipper dashboard
    await expect(page.getByText('Shipper Dashboard')).toBeVisible();
    await expect(page.getByText('Anu Garments - Shipper Account')).toBeVisible();
    
    // Verify shipper features are available
    const navigation = page.locator('[data-test="main-navigation"]');
    
    // Shipper menu items
    await expect(navigation.getByText('Vendors')).toBeVisible();
    await expect(navigation.getByText('Bookings')).toBeVisible();
    await expect(navigation.getByText('Rate Management')).toBeVisible();
    await expect(navigation.getByText('Analytics')).toBeVisible();
    
    // Check vendor management
    await page.click('[data-test="nav-vendors"]');
    await expect(page).toHaveURL(/\/vendors/);
    await expect(page.getByText('Vendor Management')).toBeVisible();
    await expect(page.getByText('Invite Vendor')).toBeVisible();
    
    // Should see existing LSP relationship
    await expect(page.getByText('Preferred Vendors')).toBeVisible();
    const tollVendor = page.locator('[data-test="vendor-row"]', { hasText: 'Toll Group' });
    await expect(tollVendor).toBeVisible();
    await expect(tollVendor.getByText('LSP Partner')).toBeVisible();
    
    // Check billing shows shipper plan
    await page.goto(`/home/anu-garments-shipper/billing`);
    await expect(page.getByText('Shipper Growth')).toBeVisible();
    await expect(page.getByText('$299/month')).toBeVisible();
    await expect(page.getByText('Usage This Month')).toBeVisible();
    await expect(page.getByText('0 / 500 shipments')).toBeVisible();
    
    // Can switch between customer and shipper contexts
    await page.click('[data-test="account-switcher"]');
    await expect(page.getByText('Anu Garments (Customer)')).toBeVisible();
    await expect(page.getByText('Anu Garments (Shipper)')).toBeVisible();
    
    // Switch to customer context
    await page.click('[data-test="switch-to-customer"]');
    await page.waitForURL(/\/home/);
    
    // Should see customer dashboard
    await expect(page.getByText('Customer Dashboard')).toBeVisible();
    await expect(page.getByText('Your Logistics Partner: Toll Group')).toBeVisible();
    
    // Switch back to shipper
    await page.click('[data-test="account-switcher"]');
    await page.click('[data-test="switch-to-shipper"]');
    
    // Create first booking as shipper
    await page.click('[data-test="nav-bookings"]');
    await page.click('[data-test="create-booking"]');
    
    // Fill booking details
    await helpers.fillFormField('Reference Number', 'ANU-SHIP-001');
    await helpers.selectOption('Service Type', 'ocean-fcl');
    await helpers.fillFormField('Origin', 'Mumbai, India');
    await helpers.fillFormField('Destination', 'Los Angeles, USA');
    await helpers.fillFormField('Commodity', 'Garments');
    await helpers.fillFormField('Container Type', '40HC');
    await helpers.fillFormField('Quantity', '2');
    
    // Select vendor (Toll Group)
    await helpers.selectOption('Preferred Vendor', 'Toll Group');
    
    // Submit booking
    await page.click('[data-test="submit-booking"]');
    await helpers.waitForToast('Booking created successfully');
    
    // Take screenshot of dual account access
    await helpers.takeScreenshot('customer-shipper-dual-account');
  });

  test('Verify account relationships and permissions', async ({ page }) => {
    // Login as super admin to verify account structure
    await helpers.loginWithTOTP(TEST_ACCOUNTS.superAdmin.email, TEST_ACCOUNTS.superAdmin.password);
    
    // Navigate to account details
    await page.goto('/admin/accounts');
    await helpers.fillFormField('Search', 'Anu Garments');
    
    // Should see both accounts
    const accounts = page.locator('[data-test="account-row"]');
    await expect(accounts).toHaveCount(2);
    
    // Customer account
    const customerAccount = accounts.filter({ hasText: 'Customer' });
    await expect(customerAccount).toBeVisible();
    await expect(customerAccount.getByText('Active')).toBeVisible();
    await expect(customerAccount.getByText('LSP: Toll Group')).toBeVisible();
    
    // Shipper account
    const shipperAccount = accounts.filter({ hasText: 'Shipper' });
    await expect(shipperAccount).toBeVisible();
    await expect(shipperAccount.getByText('Active')).toBeVisible();
    await expect(shipperAccount.getByText('Growth Plan')).toBeVisible();
    
    // Click on shipper account
    await shipperAccount.getByRole('button', { name: 'View Details' }).click();
    
    // Check account details
    await expect(page.getByText('Account Details')).toBeVisible();
    await expect(page.getByText('Account Type: Shipper')).toBeVisible();
    await expect(page.getByText('Status: Active')).toBeVisible();
    await expect(page.getByText('Plan: Shipper Growth')).toBeVisible();
    await expect(page.getByText('Linked Customer Account: Yes')).toBeVisible();
    
    // Check relationships tab
    await page.click('[data-test="relationships-tab"]');
    await expect(page.getByText('Customer Account Link')).toBeVisible();
    await expect(page.getByText('Same user owns both accounts')).toBeVisible();
    
    // Check activity log
    await page.click('[data-test="activity-tab"]');
    const activities = [
      'Shipper account created',
      'Application approved',
      'Pricing tier: Growth selected',
      'Documents verified',
      'Upgraded from customer account'
    ];
    
    for (const activity of activities) {
      await expect(page.getByText(activity)).toBeVisible();
    }
  });
});