import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';

test.describe('LSP Invites Customer and Customer Joins', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('LSP invites customer to join their network', async ({ page }) => {
    // Step 1: Login as LSP (Toll Group)
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to customers
    await page.click('[data-test="nav-customers"]');
    await expect(page).toHaveURL(/\/customers/);
    
    // Step 2: Invite new customer
    await page.click('[data-test="invite-customer-button"]');
    
    // Fill customer invitation form
    await helpers.fillFormField('Company Name', TEST_ACCOUNTS.lspCustomer.accountName);
    await helpers.fillFormField('Contact Person', 'Anu Sharma');
    await helpers.fillFormField('Contact Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Contact Phone', '+91-11-2345-6789');
    
    // Select customer type
    await helpers.selectOption('Customer Type', 'importer_exporter');
    
    // Industry
    await helpers.selectOption('Industry', 'textiles_apparel');
    
    // Expected shipping volume
    await helpers.selectOption('Monthly Volume', '50-100');
    
    // Services needed
    await page.check('[data-test="service-ocean-freight"]');
    await page.check('[data-test="service-air-freight"]');
    await page.check('[data-test="service-door-to-door"]');
    await page.check('[data-test="service-customs-clearance"]');
    
    // Trade lanes
    await page.click('[data-test="add-trade-lane"]');
    await helpers.selectOption('Origin Country', 'India');
    await helpers.selectOption('Destination Country', 'United States');
    
    await page.click('[data-test="add-trade-lane"]');
    await helpers.selectOption('Origin Country', 'India');
    await helpers.selectOption('Destination Country', 'United Kingdom');
    
    // Special requirements
    await page.fill(
      'textarea[name="specialRequirements"]',
      'Requires temperature-controlled shipping for certain textile products. Need real-time tracking and documentation support.'
    );
    
    // Personal message
    await page.fill(
      'textarea[name="personalMessage"]',
      `Dear Anu Garments team,
      
      We would be delighted to support your international logistics needs. 
      Toll Group offers comprehensive supply chain solutions tailored for the textile industry.
      
      Looking forward to partnering with you.`
    );
    
    // Send invitation
    await page.click('[data-test="send-customer-invitation"]');
    await helpers.waitForToast('Customer invitation sent successfully');
    
    // Step 3: Verify email sent
    const customerEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.lspCustomer.email,
      'Invitation to Join'
    );
    
    expect(customerEmail).toBeTruthy();
    expect(customerEmail.body).toContain('Toll Group');
    expect(customerEmail.body).toContain('logistics partner');
  });

  test('Customer accepts invitation and creates account', async ({ page }) => {
    // Get invitation email
    const customerEmail = await mailpit.getLatestEmail(
      TEST_ACCOUNTS.lspCustomer.email,
      'Invitation to Join'
    );
    
    const inviteLink = mailpit.extractLink(customerEmail.html || customerEmail.body, 'Accept Invitation');
    await page.goto(inviteLink!);
    
    // Should see customer onboarding
    await expect(page.getByText('Join Toll Group Network')).toBeVisible();
    await expect(page.getByText('Complete logistics solutions')).toBeVisible();
    
    // Create account
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await helpers.fillFormField('Confirm Password', TEST_ACCOUNTS.lspCustomer.password);
    
    // Company details
    await helpers.fillFormField('Company Legal Name', 'Anu Garments Private Limited');
    await helpers.fillFormField('Registration Number', 'CIN-U17110DL2010PTC123456');
    await helpers.fillFormField('Tax ID', 'GSTIN-07AAACA1234A1Z5');
    await helpers.fillFormField('Import/Export Code', 'IEC-0310123456');
    
    // Address
    await helpers.fillFormField('Business Address', '123 Textile Park, Sector 63, Noida, UP 201301, India');
    await helpers.fillFormField('Billing Address', 'Same as above');
    
    // Business details
    await page.fill(
      'textarea[name="businessDescription"]',
      `Anu Garments is a leading manufacturer and exporter of ready-made garments, 
      specializing in women's ethnic wear and contemporary fashion. With over 15 years 
      in the industry, we export to major retailers in the US, UK, and EU markets.`
    );
    
    // Product categories
    await page.check('[data-test="product-womens-clothing"]');
    await page.check('[data-test="product-ethnic-wear"]');
    await page.check('[data-test="product-accessories"]');
    
    // Accept terms
    await page.check('[data-test="accept-terms"]');
    await page.check('[data-test="accept-lsp-agreement"]');
    
    // Create account
    await page.click('[data-test="create-customer-account"]');
    
    // Should redirect to customer dashboard
    await page.waitForURL(/\/home/);
    await expect(page.getByText('Welcome to Trizel')).toBeVisible();
    
    // Complete profile setup
    await page.click('[data-test="complete-profile"]');
    
    // Add team members
    await page.click('[data-test="add-team-member"]');
    await helpers.fillFormField('Name', 'Rajesh Kumar');
    await helpers.fillFormField('Email', 'rajesh@anugarments.com');
    await helpers.selectOption('Role', 'logistics_manager');
    await page.click('[data-test="send-invite"]');
    
    // Skip for now
    await page.click('[data-test="skip-team-setup"]');
    
    // Shipping preferences
    await page.check('[data-test="incoterm-fob"]');
    await page.check('[data-test="incoterm-cif"]');
    await helpers.selectOption('Preferred Payment Terms', 'net30');
    
    // Document preferences
    await page.check('[data-test="doc-commercial-invoice"]');
    await page.check('[data-test="doc-packing-list"]');
    await page.check('[data-test="doc-bill-of-lading"]');
    await page.check('[data-test="doc-certificate-of-origin"]');
    
    await page.click('[data-test="save-preferences"]');
    await helpers.waitForToast('Profile setup complete');
  });

  test('Customer can access LSP services and rate cards', async ({ page }) => {
    // Login as customer
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Should see customer dashboard with LSP info
    await expect(page.getByText('Your Logistics Partner')).toBeVisible();
    await expect(page.getByText('Toll Group')).toBeVisible();
    
    // Navigate to rate cards
    await page.click('[data-test="nav-rate-cards"]');
    
    // Should see LSP's rate cards
    await expect(page.getByText('Available Rate Cards')).toBeVisible();
    await expect(page.getByText('Toll Ocean Freight Rates')).toBeVisible();
    
    // View rate card details
    const rateCard = page.locator('[data-test="rate-card-row"]').first();
    await rateCard.click();
    
    // Check rates
    await expect(page.getByText('Trade Lane: AUMEL → INMAA')).toBeVisible();
    await expect(page.getByText('$1,500 per container')).toBeVisible();
    
    // Request quote using rate card
    await page.click('[data-test="request-quote"]');
    
    // Fill quote request
    await helpers.fillFormField('Origin', 'Mumbai, India');
    await helpers.fillFormField('Destination', 'Los Angeles, USA');
    await helpers.selectOption('Container Type', '20GP');
    await helpers.fillFormField('Quantity', '2');
    await helpers.fillFormField('Commodity', 'Garments');
    await helpers.fillFormField('Ready Date', '2024-02-01');
    
    await page.click('[data-test="submit-quote-request"]');
    await helpers.waitForToast('Quote request submitted');
  });

  test('LSP can manage customer relationship', async ({ page }) => {
    // Login as LSP
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to customers
    await page.click('[data-test="nav-customers"]');
    
    // Find Anu Garments
    const customerRow = page.locator('[data-test="customer-row"]', {
      hasText: TEST_ACCOUNTS.lspCustomer.accountName
    });
    
    await expect(customerRow).toBeVisible();
    await expect(customerRow.getByText('Active')).toBeVisible();
    
    // View customer profile
    await customerRow.click();
    
    // Customer details
    await expect(page.getByText('Customer Profile')).toBeVisible();
    await expect(page.getByText('Anu Garments Private Limited')).toBeVisible();
    await expect(page.getByText('Textiles & Apparel')).toBeVisible();
    
    // Set credit terms
    await page.click('[data-test="credit-terms-tab"]');
    
    await helpers.fillFormField('Credit Limit', '100000');
    await helpers.selectOption('Payment Terms', 'net30');
    await helpers.selectOption('Currency', 'USD');
    
    // Add special rates
    await page.click('[data-test="add-special-rate"]');
    await helpers.selectOption('Trade Lane', 'India to USA');
    await helpers.fillFormField('Discount', '5');
    await helpers.selectOption('Valid Until', '2024-12-31');
    
    await page.click('[data-test="save-credit-terms"]');
    await helpers.waitForToast('Credit terms updated');
    
    // Check customer activity
    await page.click('[data-test="activity-tab"]');
    
    await expect(page.getByText('Recent Activity')).toBeVisible();
    await expect(page.getByText('Quote requested')).toBeVisible();
    await expect(page.getByText('Profile completed')).toBeVisible();
    await expect(page.getByText('Account created')).toBeVisible();
    
    // View quote request
    await page.click('[data-test="quotes-tab"]');
    
    const quoteRequest = page.locator('[data-test="quote-row"]').first();
    await expect(quoteRequest).toBeVisible();
    await expect(quoteRequest.getByText('Mumbai → Los Angeles')).toBeVisible();
    await expect(quoteRequest.getByText('2 x 20GP')).toBeVisible();
    
    // Respond to quote
    await quoteRequest.getByRole('button', { name: 'Respond' }).click();
    
    await helpers.fillFormField('Ocean Freight', '2950'); // $1475 per container
    await helpers.fillFormField('Documentation', '100');
    await helpers.fillFormField('Customs Clearance', '350');
    await helpers.fillFormField('Inland Transport', '400');
    await helpers.fillFormField('Total', '3800');
    
    await helpers.fillFormField('Transit Time', '25-30 days');
    await helpers.fillFormField('Valid Until', '2024-01-31');
    
    await page.fill(
      'textarea[name="notes"]',
      'Special rate applied for Anu Garments. Price includes all charges from Mumbai port to LA delivery.'
    );
    
    await page.click('[data-test="send-quote"]');
    await helpers.waitForToast('Quote sent to customer');
  });

  test('Customer receives and can accept quote', async ({ page }) => {
    // Check email
    const quoteEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.lspCustomer.email,
      'Quote from Toll Group'
    );
    
    expect(quoteEmail).toBeTruthy();
    expect(quoteEmail.body).toContain('$3,800');
    expect(quoteEmail.body).toContain('25-30 days');
    
    // Login as customer
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to quotes
    await page.click('[data-test="nav-quotes"]');
    
    // Find received quote
    const quote = page.locator('[data-test="quote-row"]', {
      hasText: '$3,800'
    });
    
    await expect(quote).toBeVisible();
    await expect(quote.getByText('Pending')).toBeVisible();
    
    // View quote details
    await quote.click();
    
    await expect(page.getByText('Quote Details')).toBeVisible();
    await expect(page.getByText('Ocean Freight: $2,950')).toBeVisible();
    await expect(page.getByText('Total: $3,800')).toBeVisible();
    
    // Accept quote
    await page.click('[data-test="accept-quote"]');
    
    // Confirm
    await page.check('[data-test="confirm-terms"]');
    await page.click('[data-test="confirm-accept"]');
    
    await helpers.waitForToast('Quote accepted. Booking created.');
    
    // Should redirect to booking
    await expect(page).toHaveURL(/\/bookings/);
    await expect(page.getByText('Booking Confirmed')).toBeVisible();
    
    // Take screenshot
    await helpers.takeScreenshot('customer-booking-confirmed');
  });
});