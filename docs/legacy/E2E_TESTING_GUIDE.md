# E2E Testing Guide for Trizel Platform

This guide documents the comprehensive end-to-end (E2E) test suite for the Trizel logistics platform, covering all major user flows and integrations.

## Overview

The E2E test suite validates the complete user journeys across different account types:
- Super Admin
- Shipper
- Vendor
- LSP (Logistics Service Provider)
- Customer

## Test Architecture

### Test Utilities

1. **TOTP Generation** (`/apps/e2e/tests/utils/totp.ts`)
   - Generates Time-based One-Time Passwords for MFA authentication
   - Uses the secret: `NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE`
   - Compatible with standard TOTP authenticators

2. **Mailpit Integration** (`/apps/e2e/tests/utils/mailpit.ts`)
   - Interfaces with local Mailpit server at `http://localhost:54324`
   - Extracts verification codes, invitation links, and email content
   - Supports email-based workflows like invitations and notifications

3. **Test Helpers** (`/apps/e2e/tests/utils/test-helpers.ts`)
   - Common helper functions for form filling, navigation, and assertions
   - Pre-configured test accounts
   - Screenshot capture utilities

### Test Accounts

All test accounts use the password: `testingpassword`

| Account Type | Email | Account Name | Purpose |
|--------------|-------|--------------|---------|
| Customer | test@trizel.ai | Malvinscm | Initial customer account |
| Super Admin | superadmin@trizel.ai | - | Platform administration |
| Shipper | admin@ksheera.com | Ksheera Impex | Shipper operations |
| Vendor | toll_admin@toll.com.au | Toll Group | Vendor/LSP operations |
| LSP Customer | admin@anugarments.com | Anu Garments | Customer of LSP |

## Test Flows

### 1. Super Admin Creates Shipper Account
**File:** `/apps/e2e/tests/01-super-admin-creates-shipper.spec.ts`

**Flow:**
1. Super admin logs in with TOTP authentication
2. Creates new shipper account "Ksheera Impex"
3. Selects pricing tier (Growth - $149/month)
4. Shipper receives invitation email
5. Shipper completes account setup
6. Profile completion with business details

**Key Validations:**
- TOTP authentication flow
- Email delivery via Mailpit
- Pricing tier application
- Account permissions

### 2. Shipper Invites Vendor
**File:** `/apps/e2e/tests/02-shipper-invites-vendor.spec.ts`

**Flow:**
1. Shipper logs in and navigates to vendor management
2. Invites "Toll Group" as freight forwarder
3. Vendor accepts invitation and creates account
4. Vendor creates rate card with ocean freight rates
5. Shipper reviews and approves rate card
6. Vendor analytics and relationship management

**Key Features:**
- Vendor invitation workflow
- Rate card creation and approval
- Multi-tier pricing structure
- Performance analytics

### 3. Vendor Creates LSP Account
**File:** `/apps/e2e/tests/03-vendor-creates-lsp-account.spec.ts`

**Flow:**
1. Vendor upgrades to LSP account
2. Fills comprehensive LSP application
3. Selects LSP Professional tier ($499/month)
4. Uploads KYC documents
5. Super admin reviews and approves
6. LSP features activated

**Key Components:**
- Account upgrade workflow
- Document upload and verification
- Pricing tier selection
- Admin approval process
- Feature activation

### 4. LSP Invites Customer
**File:** `/apps/e2e/tests/04-lsp-invites-customer.spec.ts`

**Flow:**
1. LSP invites "Anu Garments" as customer
2. Customer accepts and creates account
3. Customer profile setup with business details
4. Access to LSP rate cards and services
5. Quote request and response flow
6. Booking creation

**Features Tested:**
- Customer onboarding
- LSP-customer relationship
- Quote management
- Service access controls

### 5. Customer Creates Shipper Account
**File:** `/apps/e2e/tests/05-customer-creates-shipper-account.spec.ts`

**Flow:**
1. Customer upgrades to shipper account
2. Completes shipper application with export details
3. Selects Shipper Growth tier ($299/month)
4. Uploads business documents
5. Super admin reviews and approves
6. Dual account access (Customer + Shipper)

**Unique Features:**
- Account type upgrade
- Dual account context switching
- Export/import credentials
- Existing relationship preservation

### 6. Invoice Validation Flow
**File:** `/apps/e2e/tests/06-invoice-validation-flow.spec.ts`

**Flow:**
1. LSP creates invoice for customer
2. Charges pulled from approved rate cards
3. System validates invoice against rate cards
4. Automatic rate compliance checking
5. Dispute resolution for discrepancies
6. Reconciliation and reporting

**Advanced Features:**
- Automated rate validation
- Compliance scoring
- Dispute management
- Credit note issuance
- Reconciliation reports

## Running the Tests

### Prerequisites

1. **Local Development Environment**
   ```bash
   pnpm install
   pnpm supabase:web:start
   pnpm dev
   ```

2. **Mailpit Email Server**
   ```bash
   docker run -p 8025:8025 -p 1025:1025 axllent/mailpit
   ```
   Or check Supabase Inbucket at http://localhost:54324

3. **Environment Variables**
   ```env
   BASE_URL=http://localhost:3000
   MAILPIT_URL=http://localhost:54324
   ENABLE_BILLING_TESTS=true
   ENABLE_TEAM_ACCOUNT_TESTS=true
   ```

### Execution Commands

**Run all E2E tests:**
```bash
pnpm --filter e2e test
```

**Run specific test file:**
```bash
pnpm --filter e2e test 01-super-admin-creates-shipper
```

**Run with UI mode (interactive):**
```bash
pnpm --filter e2e test:ui
```

**Debug mode:**
```bash
pnpm --filter e2e test:debug
```

**Generate HTML report:**
```bash
pnpm --filter e2e test:report
```

## Test Data Management

### Seeded Data
The tests expect certain data to be pre-seeded:
- Test accounts (customer and super admin)
- Basic role permissions
- Default pricing tiers

### Data Isolation
- Each test creates its own data
- Tests are designed to be idempotent
- No cleanup between tests (accumulative testing)

### Screenshots
- Captured automatically on failure
- Stored in `/apps/e2e/screenshots/`
- Named with timestamp for uniqueness

## Best Practices

1. **Sequential Execution**
   - Tests run in order (01, 02, 03...)
   - Later tests depend on earlier test data
   - Single worker configuration ensures order

2. **Waiting Strategies**
   - Use `waitForSelector` over fixed timeouts
   - Wait for navigation completion
   - Check for toast messages as operation confirmations

3. **Selectors**
   - Prefer `data-test` attributes
   - Use text content for user-facing elements
   - Combine selectors for specificity

4. **Error Handling**
   - Tests include retry logic
   - Detailed error messages
   - Screenshot on failure

## Troubleshooting

### Common Issues

1. **TOTP Authentication Fails**
   - Ensure system time is synchronized
   - Check TOTP secret matches
   - Verify 30-second time window

2. **Email Not Received**
   - Check Mailpit is running
   - Verify email URLs in tests
   - Check Supabase email configuration

3. **Rate Card Validation Errors**
   - Ensure rate cards are approved
   - Check date ranges are valid
   - Verify charge codes match

4. **Timeout Errors**
   - Increase timeout in playwright.config.ts
   - Check service health
   - Review network conditions

## Maintenance

### Adding New Tests

1. Create test file with sequential number
2. Import test utilities
3. Follow existing patterns
4. Update this documentation

### Updating Test Data

1. Modify seed data if needed
2. Update test account constants
3. Ensure backward compatibility

### CI/CD Integration

Configure GitHub Actions:
```yaml
- name: Run E2E tests
  run: |
    pnpm install
    pnpm --filter e2e test
  env:
    CI: true
```

## Future Enhancements

1. **Parallel Test Execution**
   - Isolate test data per worker
   - Use unique account prefixes
   - Implement cleanup strategies

2. **Visual Regression Testing**
   - Add screenshot comparisons
   - Track UI changes
   - Integrate with CI

3. **Performance Testing**
   - Measure page load times
   - Track API response times
   - Set performance budgets

4. **Extended Scenarios**
   - Multi-currency invoicing
   - Bulk operations
   - Advanced analytics flows