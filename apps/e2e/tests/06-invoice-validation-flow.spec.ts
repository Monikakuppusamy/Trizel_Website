import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';
import { MailpitHelper } from './utils/mailpit';

test.describe('Invoice Validation Against Rate Cards', () => {
  let helpers: TestHelpers;
  let mailpit: MailpitHelper;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
    mailpit = new MailpitHelper(page);
  });

  test('LSP creates and sends invoice to customer', async ({ page }) => {
    // Step 1: Login as LSP (Toll Group)
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to invoices
    await page.click('[data-test="nav-invoices"]');
    await expect(page).toHaveURL(/\/invoices/);
    
    // Create new invoice
    await page.click('[data-test="create-invoice"]');
    
    // Select customer
    await helpers.selectOption('Customer', 'Anu Garments');
    
    // Invoice details
    await helpers.fillFormField('Invoice Number', 'INV-TOLL-2024-001');
    await helpers.fillFormField('Invoice Date', '2024-01-15');
    await helpers.fillFormField('Due Date', '2024-02-15');
    
    // Reference details
    await helpers.fillFormField('Booking Reference', 'BKG-ANU-001');
    await helpers.fillFormField('BL Number', 'TOLLU2401001');
    await helpers.fillFormField('Vessel/Voyage', 'MSC ANNA / 401W');
    
    // Shipment details
    await helpers.selectOption('Service Type', 'Ocean Freight FCL');
    await helpers.fillFormField('Origin', 'Mumbai, India (INMAA)');
    await helpers.fillFormField('Destination', 'Los Angeles, USA (USLAX)');
    await helpers.fillFormField('ETD', '2024-01-05');
    await helpers.fillFormField('ETA', '2024-01-30');
    
    // Container details
    await page.click('[data-test="add-container"]');
    await helpers.fillFormField('Container Number', 'TOLU1234567');
    await helpers.selectOption('Container Type', '40HC');
    await helpers.fillFormField('Commodity', 'Garments');
    await helpers.fillFormField('Weight', '15000');
    await helpers.selectOption('Weight Unit', 'KG');
    
    // Add charges based on approved rate card
    await page.click('[data-test="add-charge-from-rate-card"]');
    
    // Should see available rate cards
    await expect(page.getByText('Select Rate Card')).toBeVisible();
    const rateCard = page.locator('[data-test="rate-card-option"]', {
      hasText: 'Toll Ocean Freight Rates Q1 2024'
    });
    await rateCard.click();
    
    // Charges should auto-populate from rate card
    await expect(page.getByText('Charges from Rate Card')).toBeVisible();
    
    // Ocean freight charge
    const oceanFreight = page.locator('[data-test="charge-row"]', { hasText: 'OCEAN-FREIGHT' });
    await expect(oceanFreight).toBeVisible();
    await expect(oceanFreight.getByText('$1,500.00')).toBeVisible();
    await expect(oceanFreight.getByText('per container')).toBeVisible();
    
    // Documentation fee
    const docFee = page.locator('[data-test="charge-row"]', { hasText: 'DOC-FEE' });
    await expect(docFee).toBeVisible();
    await expect(docFee.getByText('$50.00')).toBeVisible();
    await expect(docFee.getByText('per shipment')).toBeVisible();
    
    // Add additional charges not in rate card
    await page.click('[data-test="add-manual-charge"]');
    await helpers.selectOption('Charge Code', 'THC-ORIGIN');
    await helpers.fillFormField('Description', 'Terminal Handling Charges - Origin');
    await helpers.fillFormField('Amount', '250');
    await helpers.selectOption('Currency', 'USD');
    await helpers.selectOption('Unit', 'container');
    
    await page.click('[data-test="add-manual-charge"]');
    await helpers.selectOption('Charge Code', 'SEAL-FEE');
    await helpers.fillFormField('Description', 'Container Seal Fee');
    await helpers.fillFormField('Amount', '25');
    await helpers.selectOption('Currency', 'USD');
    await helpers.selectOption('Unit', 'container');
    
    // Calculate totals
    await page.click('[data-test="calculate-total"]');
    
    // Verify totals
    await expect(page.getByText('Subtotal: $1,825.00')).toBeVisible();
    await expect(page.getByText('Tax (GST 18%): $328.50')).toBeVisible();
    await expect(page.getByText('Total: $2,153.50')).toBeVisible();
    
    // Add payment instructions
    await page.fill(
      'textarea[name="paymentInstructions"]',
      `Please remit payment to:
      Bank: State Bank of India
      Account: 9876543210
      SWIFT: SBININBB456
      Reference: ${TEST_ACCOUNTS.lspCustomer.accountName} - INV-TOLL-2024-001`
    );
    
    // Add notes
    await page.fill(
      'textarea[name="notes"]',
      'All charges are as per approved rate card dated 2024-01-01. Additional charges for origin THC and seal fee as per actual.'
    );
    
    // Attach supporting documents
    await page.click('[data-test="attach-documents"]');
    await page.check('[data-test="attach-bl"]');
    await page.check('[data-test="attach-rate-card"]');
    await page.check('[data-test="attach-delivery-proof"]');
    
    // Preview invoice
    await page.click('[data-test="preview-invoice"]');
    
    // Verify preview
    await expect(page.getByText('Invoice Preview')).toBeVisible();
    await expect(page.getByText('INV-TOLL-2024-001')).toBeVisible();
    await expect(page.getByText('Total Due: $2,153.50')).toBeVisible();
    
    await page.click('[data-test="close-preview"]');
    
    // Send invoice
    await page.click('[data-test="send-invoice"]');
    
    // Confirm sending
    await page.check('[data-test="confirm-details"]');
    await page.click('[data-test="confirm-send"]');
    
    await helpers.waitForToast('Invoice sent successfully');
    
    // Verify email sent
    const invoiceEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.lspCustomer.email,
      'Invoice from Toll Group'
    );
    
    expect(invoiceEmail).toBeTruthy();
    expect(invoiceEmail.body).toContain('INV-TOLL-2024-001');
    expect(invoiceEmail.body).toContain('$2,153.50');
  });

  test('Customer receives invoice and system validates against rate cards', async ({ page }) => {
    // Login as customer
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to invoices
    await page.click('[data-test="nav-invoices"]');
    
    // Should see new invoice
    const invoice = page.locator('[data-test="invoice-row"]', {
      hasText: 'INV-TOLL-2024-001'
    });
    
    await expect(invoice).toBeVisible();
    await expect(invoice.getByText('Pending Review')).toBeVisible();
    await expect(invoice.getByText('$2,153.50')).toBeVisible();
    
    // Click to view invoice
    await invoice.click();
    
    // Invoice details page
    await expect(page.getByText('Invoice Details')).toBeVisible();
    await expect(page.getByText('Automatic Validation')).toBeVisible();
    
    // System should automatically validate charges
    await expect(page.getByText('Validating charges...')).toBeVisible();
    
    // Wait for validation to complete
    await page.waitForSelector('[data-test="validation-complete"]', { timeout: 10000 });
    
    // Check validation results
    await expect(page.getByText('Validation Results')).toBeVisible();
    
    // Rate card matched charges
    const validatedCharges = page.locator('[data-test="validated-charges"]');
    await expect(validatedCharges.getByText('OCEAN-FREIGHT')).toBeVisible();
    await expect(validatedCharges.getByText('Matched with rate card')).toBeVisible();
    await expect(validatedCharges.getByText('✓ Rate: $1,500 (Approved)')).toBeVisible();
    
    await expect(validatedCharges.getByText('DOC-FEE')).toBeVisible();
    await expect(validatedCharges.getByText('Matched with rate card')).toBeVisible();
    await expect(validatedCharges.getByText('✓ Rate: $50 (Approved)')).toBeVisible();
    
    // Additional charges requiring review
    const additionalCharges = page.locator('[data-test="additional-charges"]');
    await expect(additionalCharges.getByText('THC-ORIGIN')).toBeVisible();
    await expect(additionalCharges.getByText('Not in rate card - Manual review required')).toBeVisible();
    await expect(additionalCharges.getByText('Amount: $250')).toBeVisible();
    
    await expect(additionalCharges.getByText('SEAL-FEE')).toBeVisible();
    await expect(additionalCharges.getByText('Not in rate card - Manual review required')).toBeVisible();
    await expect(additionalCharges.getByText('Amount: $25')).toBeVisible();
    
    // Validation summary
    await expect(page.getByText('Validation Summary')).toBeVisible();
    await expect(page.getByText('Rate Card Charges: $1,550.00 ✓')).toBeVisible();
    await expect(page.getByText('Additional Charges: $275.00 ⚠')).toBeVisible();
    await expect(page.getByText('Total Validated: 87.1%')).toBeVisible();
    
    // Check historical rate comparison
    await page.click('[data-test="view-rate-history"]');
    
    await expect(page.getByText('Historical Rate Analysis')).toBeVisible();
    await expect(page.getByText('Ocean Freight (INMAA → USLAX)')).toBeVisible();
    await expect(page.getByText('Current Rate: $1,500')).toBeVisible();
    await expect(page.getByText('3-month Average: $1,520')).toBeVisible();
    await expect(page.getByText('Within acceptable range ✓')).toBeVisible();
    
    await page.click('[data-test="close-rate-history"]');
    
    // Review additional charges
    await page.click('[data-test="review-additional-charges"]');
    
    // THC charge review
    const thcReview = page.locator('[data-test="charge-review"]', { hasText: 'THC-ORIGIN' });
    await thcReview.getByRole('button', { name: 'Research' }).click();
    
    // System shows market rates
    await expect(page.getByText('Market Rate Comparison')).toBeVisible();
    await expect(page.getByText('THC Mumbai Port')).toBeVisible();
    await expect(page.getByText('Market Range: $200-300')).toBeVisible();
    await expect(page.getByText('Charged: $250 ✓')).toBeVisible();
    
    // Approve THC charge
    await thcReview.getByRole('button', { name: 'Approve' }).click();
    await helpers.fillFormField('Approval Note', 'THC charge within market range');
    await page.click('[data-test="confirm-approve"]');
    
    // Seal fee review
    const sealReview = page.locator('[data-test="charge-review"]', { hasText: 'SEAL-FEE' });
    await sealReview.getByRole('button', { name: 'Approve' }).click();
    await helpers.fillFormField('Approval Note', 'Standard seal fee');
    await page.click('[data-test="confirm-approve"]');
    
    // All charges now approved
    await expect(page.getByText('All Charges Validated')).toBeVisible();
    
    // Approve invoice
    await page.click('[data-test="approve-invoice"]');
    
    // Add approval comments
    await page.fill(
      'textarea[name="approvalComments"]',
      'Invoice validated against rate card. Additional charges for THC and seal fee approved as within market rates.'
    );
    
    await page.click('[data-test="confirm-approval"]');
    
    await helpers.waitForToast('Invoice approved');
    
    // Invoice status should update
    await expect(page.getByText('Status: Approved')).toBeVisible();
    await expect(page.getByText('Ready for Payment')).toBeVisible();
  });

  test('System tracks rate card compliance and generates alerts', async ({ page }) => {
    // Login as LSP to view compliance dashboard
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to analytics
    await page.click('[data-test="nav-analytics"]');
    await page.click('[data-test="rate-compliance-tab"]');
    
    // Rate compliance dashboard
    await expect(page.getByText('Rate Card Compliance')).toBeVisible();
    
    // Customer compliance scores
    const customerCompliance = page.locator('[data-test="customer-compliance"]', {
      hasText: 'Anu Garments'
    });
    
    await expect(customerCompliance).toBeVisible();
    await expect(customerCompliance.getByText('Compliance Score: 87.1%')).toBeVisible();
    await expect(customerCompliance.getByText('1 invoice processed')).toBeVisible();
    
    // Click for details
    await customerCompliance.click();
    
    // Compliance details
    await expect(page.getByText('Compliance Breakdown')).toBeVisible();
    await expect(page.getByText('Rate Card Charges: 100% compliant')).toBeVisible();
    await expect(page.getByText('Additional Charges: 12.9% of total')).toBeVisible();
    
    // Common additional charges
    await expect(page.getByText('Frequent Additional Charges')).toBeVisible();
    await expect(page.getByText('THC-ORIGIN: 1 occurrence')).toBeVisible();
    await expect(page.getByText('SEAL-FEE: 1 occurrence')).toBeVisible();
    
    // Recommendations
    await expect(page.getByText('Recommendations')).toBeVisible();
    await expect(page.getByText('Consider adding THC to standard rate card')).toBeVisible();
    
    // Now check customer's view
    await helpers.logout();
    
    // Login as customer
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to cost analytics
    await page.click('[data-test="nav-analytics"]');
    await page.click('[data-test="cost-analysis-tab"]');
    
    // Should see cost trends
    await expect(page.getByText('Shipping Cost Analysis')).toBeVisible();
    await expect(page.getByText('LSP: Toll Group')).toBeVisible();
    
    // Invoice summary
    await expect(page.getByText('Total Invoiced: $2,153.50')).toBeVisible();
    await expect(page.getByText('Rate Card Charges: $1,550.00 (71.9%)')).toBeVisible();
    await expect(page.getByText('Additional Charges: $275.00 (12.8%)')).toBeVisible();
    await expect(page.getByText('Taxes: $328.50 (15.3%)')).toBeVisible();
    
    // Rate stability
    await expect(page.getByText('Rate Stability')).toBeVisible();
    await expect(page.getByText('Ocean Freight: Stable ✓')).toBeVisible();
    await expect(page.getByText('No rate increases in current period')).toBeVisible();
    
    // Cost optimization suggestions
    await expect(page.getByText('Cost Optimization')).toBeVisible();
    await expect(page.getByText('Consider negotiating THC into base rate')).toBeVisible();
  });

  test('Dispute resolution for invoice discrepancies', async ({ page }) => {
    // Create a scenario with rate discrepancy
    // Login as LSP
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Create another invoice with incorrect rate
    await page.click('[data-test="nav-invoices"]');
    await page.click('[data-test="create-invoice"]');
    
    // Fill basic details
    await helpers.selectOption('Customer', 'Anu Garments');
    await helpers.fillFormField('Invoice Number', 'INV-TOLL-2024-002');
    await helpers.fillFormField('Invoice Date', '2024-01-20');
    await helpers.fillFormField('Booking Reference', 'BKG-ANU-002');
    
    // Add charge with incorrect rate (higher than rate card)
    await page.click('[data-test="add-manual-charge"]');
    await helpers.selectOption('Charge Code', 'OCEAN-FREIGHT');
    await helpers.fillFormField('Description', 'Ocean Freight FCL');
    await helpers.fillFormField('Amount', '1800'); // Should be 1500
    await helpers.selectOption('Currency', 'USD');
    await helpers.selectOption('Unit', 'container');
    
    // Send invoice
    await page.click('[data-test="quick-send"]');
    await helpers.waitForToast('Invoice sent');
    
    // Switch to customer
    await helpers.logout();
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    // View invoice
    await page.click('[data-test="nav-invoices"]');
    const disputedInvoice = page.locator('[data-test="invoice-row"]', {
      hasText: 'INV-TOLL-2024-002'
    });
    await disputedInvoice.click();
    
    // Validation should flag discrepancy
    await page.waitForSelector('[data-test="validation-complete"]');
    
    await expect(page.getByText('Rate Discrepancy Detected')).toBeVisible();
    await expect(page.getByText('OCEAN-FREIGHT: $1,800')).toBeVisible();
    await expect(page.getByText('Rate Card: $1,500')).toBeVisible();
    await expect(page.getByText('Overcharge: $300 (20%)')).toBeVisible();
    
    // Raise dispute
    await page.click('[data-test="dispute-charge"]');
    
    // Fill dispute form
    await helpers.selectOption('Dispute Type', 'rate_discrepancy');
    await helpers.selectOption('Charge', 'OCEAN-FREIGHT');
    await page.fill(
      'textarea[name="disputeReason"]',
      'Ocean freight charged at $1,800 but approved rate card shows $1,500 for this lane.'
    );
    
    // Attach rate card as evidence
    await page.check('[data-test="attach-rate-card-evidence"]');
    
    // Submit dispute
    await page.click('[data-test="submit-dispute"]');
    await helpers.waitForToast('Dispute raised successfully');
    
    // Invoice status changes
    await expect(page.getByText('Status: Disputed')).toBeVisible();
    
    // Email sent to LSP
    const disputeEmail = await mailpit.waitForEmail(
      TEST_ACCOUNTS.vendor.email,
      'Invoice Dispute - Anu Garments'
    );
    
    expect(disputeEmail).toBeTruthy();
    expect(disputeEmail.body).toContain('Rate discrepancy');
    expect(disputeEmail.body).toContain('$300 overcharge');
    
    // LSP responds to dispute
    await helpers.logout();
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.vendor.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.vendor.password);
    await page.click('button[type="submit"]');
    
    // Navigate to disputes
    await page.click('[data-test="nav-disputes"]');
    
    const dispute = page.locator('[data-test="dispute-row"]', {
      hasText: 'INV-TOLL-2024-002'
    });
    await expect(dispute).toBeVisible();
    await dispute.click();
    
    // Review dispute
    await expect(page.getByText('Dispute Details')).toBeVisible();
    await expect(page.getByText('Customer is correct')).toBeVisible();
    
    // Accept dispute and issue credit note
    await page.click('[data-test="accept-dispute"]');
    await page.fill(
      'textarea[name="resolutionNote"]',
      'Rate entry error acknowledged. Credit note will be issued for $300.'
    );
    
    await page.click('[data-test="issue-credit-note"]');
    await helpers.waitForToast('Credit note issued');
    
    // Verify resolution
    await expect(page.getByText('Dispute Resolved')).toBeVisible();
    await expect(page.getByText('Credit Note: CN-2024-001')).toBeVisible();
    await expect(page.getByText('Amount: $300')).toBeVisible();
  });

  test('Automated invoice reconciliation and reporting', async ({ page }) => {
    // Login as customer for reconciliation
    await page.goto('/auth/sign-in');
    await helpers.fillFormField('Email', TEST_ACCOUNTS.lspCustomer.email);
    await helpers.fillFormField('Password', TEST_ACCOUNTS.lspCustomer.password);
    await page.click('button[type="submit"]');
    
    await page.waitForURL(/\/home/);
    
    // Navigate to reconciliation
    await page.click('[data-test="nav-reconciliation"]');
    
    // Monthly reconciliation view
    await expect(page.getByText('Invoice Reconciliation')).toBeVisible();
    await helpers.selectOption('Period', 'January 2024');
    
    // Summary statistics
    await expect(page.getByText('Reconciliation Summary')).toBeVisible();
    await expect(page.getByText('Total Invoices: 2')).toBeVisible();
    await expect(page.getByText('Validated: 1')).toBeVisible();
    await expect(page.getByText('Disputed: 1')).toBeVisible();
    await expect(page.getByText('Total Amount: $2,153.50')).toBeVisible();
    await expect(page.getByText('Credits: $300.00')).toBeVisible();
    await expect(page.getByText('Net Payable: $1,853.50')).toBeVisible();
    
    // Rate card compliance
    await expect(page.getByText('Rate Card Compliance: 87.1%')).toBeVisible();
    
    // Download reconciliation report
    await page.click('[data-test="download-report"]');
    await helpers.selectOption('Format', 'excel');
    await page.click('[data-test="generate-report"]');
    
    // Report should include
    const downloadPromise = page.waitForEvent('download');
    await page.click('[data-test="download-file"]');
    const download = await downloadPromise;
    
    expect(download.suggestedFilename()).toContain('reconciliation-report');
    expect(download.suggestedFilename()).toContain('.xlsx');
    
    // Configure automated alerts
    await page.click('[data-test="configure-alerts"]');
    
    await page.check('[data-test="alert-rate-discrepancy"]');
    await helpers.fillFormField('Threshold', '5'); // Alert if > 5% discrepancy
    
    await page.check('[data-test="alert-compliance-drop"]');
    await helpers.fillFormField('Compliance Threshold', '85'); // Alert if < 85%
    
    await page.check('[data-test="alert-unusual-charges"]');
    
    await page.click('[data-test="save-alert-config"]');
    await helpers.waitForToast('Alert configuration saved');
    
    // Take screenshot of reconciliation dashboard
    await helpers.takeScreenshot('invoice-reconciliation-dashboard');
  });
});