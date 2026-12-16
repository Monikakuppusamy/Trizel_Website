# Testing Patterns

**Analysis Date:** 2026-03-25

## Test Framework

**Unit/Integration Test Runner:**
- Vitest (configured in `apps/web/vitest.config.ts`)
- Environment: jsdom
- Globals: enabled (no need to import `describe`/`it`/`expect` explicitly, though tests do import them)
- Setup file: `apps/web/test/setup.ts`

**Component Testing:**
- `@testing-library/react` with `@testing-library/jest-dom` matchers
- React components rendered via `render()` from testing-library

**E2E Test Runner:**
- Playwright (configured in `apps/e2e/playwright.config.ts`)
- Browser: Chromium only (Desktop Chrome)
- Test timeout: 120 seconds
- Expect timeout: 15 seconds
- Navigation timeout: 15 seconds
- Retries: 2
- Sequential execution (not fully parallel) for flow-based tests
- Screenshot on failure, video retained on failure
- Trace on first retry

**Database Testing:**
- pgTAP via `basejump-supabase_test_helpers` extension
- SQL test files in `apps/web/supabase/tests/database/`

**Run Commands:**
```bash
# Unit tests
pnpm --filter web test              # Run all unit tests (watch mode)
pnpm --filter web test:run          # Run all unit tests (single run)
pnpm --filter web test:watch        # Watch mode
pnpm --filter web test:coverage     # Run with coverage
pnpm --filter web test:ui           # Vitest UI

# E2E tests
pnpm --filter web-e2e exec playwright test <name> --workers=1  # Single file
pnpm test:e2e                       # All E2E tests via Turborepo

# Database tests
pnpm supabase:web:test              # Run pgTAP tests

# All tests via Turborepo
pnpm test                           # All test suites
pnpm test:unit                      # Unit only
pnpm test:integration               # Integration only
pnpm test:coverage                  # With coverage
```

## Test File Organization

**Unit/Integration Tests:**
- Location: Co-located with source in `__tests__/` directories
- Naming: `<descriptive-name>.test.ts` or `<descriptive-name>.test.tsx`
- Pattern: `_lib/__tests__/`, `_lib/server/__tests__/`, `_components/__tests__/`

**Directory structure example:**
```
apps/web/app/home/[account]/invoices/
├── _lib/
│   ├── __tests__/
│   │   ├── validation-actions.test.ts
│   │   ├── tolerance.test.ts
│   │   └── charge-segment-matching.test.ts
│   ├── server/
│   │   └── __tests__/
│   │       ├── task-actions.test.ts
│   │       ├── extraction-logic.test.ts
│   │       └── line-item-actions.test.ts
│   └── schemas/
│       └── __tests__/
│           ├── enhanced-extracted-data.test.ts
│           └── backward-compatibility.test.ts
├── _components/
│   └── __tests__/
│       ├── extraction-preview.test.tsx
│       └── bulk-operations.test.tsx
└── [id]/
    └── _components/
        └── __tests__/
            ├── tax-summary-card.test.tsx
            └── validation-results-ui.test.tsx
```

**E2E Tests:**
- Location: `apps/e2e/tests/`
- Naming: `<NN>-<flow-description>.spec.ts` for sequential flows, `<feature>.spec.ts` for standalone
- Organized by feature in subdirectories: `authentication/`, `team-accounts/`, `admin/`
- Utilities: `apps/e2e/tests/utils/`
- Page Objects: `apps/e2e/tests/utils/*.po.ts`

**Database Tests:**
- Location: `apps/web/supabase/tests/database/`
- Naming: `<feature>.test.sql`

## Test Structure

**Unit Test Pattern:**
```typescript
import { describe, it, expect } from 'vitest';

describe('Feature Name', () => {
  describe('Sub-feature or scenario', () => {
    it('should do specific thing when condition', () => {
      // Arrange - set up test data
      const input = { /* ... */ };

      // Act - execute the function
      const result = functionUnderTest(input);

      // Assert - verify results
      expect(result.property).toBe(expectedValue);
      expect(result.numericValue).toBeCloseTo(expected, precision);
    });
  });
});
```

**Component Test Pattern:**
```typescript
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentName } from '../component-name';

describe('ComponentName', () => {
  const mockProps = { /* default props */ };

  describe('Scenario', () => {
    it('should render expected content', () => {
      render(<ComponentName {...mockProps} />);

      expect(screen.getByText(/Expected Text/i)).toBeInTheDocument();
      expect(screen.queryByText(/Hidden Text/i)).not.toBeInTheDocument();
    });
  });
});
```

**E2E Test Pattern:**
```typescript
import { test, expect } from '@playwright/test';
import { TestHelpers, TEST_ACCOUNTS } from './utils/test-helpers';

test.describe('Feature Flow', () => {
  let helpers: TestHelpers;

  test.beforeEach(async ({ page }) => {
    helpers = new TestHelpers(page);
  });

  test('should complete user flow', async ({ page }) => {
    await helpers.loginWithTOTP(email, password);
    await page.waitForURL(/\/home/);

    // Interact and assert
    await expect(page.getByText('Expected')).toBeVisible();
  });
});
```

## Test Setup

**Global Setup (`apps/web/test/setup.ts`):**
- Imports `@testing-library/jest-dom` for DOM matchers
- Polyfills `TextEncoder`/`TextDecoder`
- Mocks `window.matchMedia`
- Mocks `next/navigation` (useRouter, useSearchParams, usePathname, useParams)
- Mocks `next/headers` (cookies, headers)
- Mocks `@kit/ui` components (Card, Badge, Separator, Table, toast)
- Sets test environment variables for Supabase

**Server-Only Stub (`apps/web/test/stubs/server-only.ts`):**
- Empty module that prevents `server-only` import from throwing in tests
- Aliased in vitest config: `'server-only': resolve(__dirname, './test/stubs/server-only.ts')`

**Vitest Path Aliases:**
- `~` maps to app root
- `@kit/ui/card`, `@kit/ui/badge`, `@kit/ui/separator` map to package source
- `@kit/shared/logger`, `@kit/supabase/*` map to package source
- `@kit` maps to packages root

## Mocking

**Framework:** Vitest `vi` module

**Supabase Client Mocking Pattern:**
```typescript
const createMockSupabase = (mockData: { ports?: string[]; carriers?: string[] }) => {
  const mockSelect = vi.fn().mockReturnThis();
  const mockEq = vi.fn().mockReturnThis();
  const mockMaybeSingle = vi.fn();

  return {
    from: vi.fn().mockImplementation((table: string) => {
      return {
        select: mockSelect.mockReturnValue({
          eq: mockEq.mockImplementation((field: string, value: string) => {
            return {
              maybeSingle: mockMaybeSingle.mockImplementation(async () => {
                // Return data based on table and value
                return { data: found ? { id: 'test-id' } : null, error: null };
              })
            };
          }),
        })
      };
    })
  };
};
```

**What to Mock:**
- `next/navigation` hooks (useRouter, useSearchParams, etc.) - globally mocked in setup
- `next/headers` (cookies, headers) - globally mocked in setup
- `@kit/ui` components - globally mocked in setup for lightweight rendering
- Supabase client - mock per-test with `vi.fn()` chain builders
- `server-only` module - stubbed to no-op

**What NOT to Mock:**
- Pure utility functions (test directly)
- Zod schemas (validate against real schemas)
- Business logic functions (test with real inputs)

## Fixtures and Factories

**Test Data:**
- Inline mock objects in test files (no centralized fixture files)
- Constants for reusable test data: `TEST_ACCOUNTS` in `apps/e2e/tests/utils/test-helpers.ts`

**Example pattern:**
```typescript
const mockCurrency = 'AUD';
const taxBreakdown: TaxBreakdown = {
  total_before_tax: 1000.00,
  tax_amount: 100.00,
  taxable_amount: 1000.00,
  non_taxable_amount: 0,
};
```

**E2E Test Accounts (defined in `apps/e2e/tests/utils/test-helpers.ts`):**
```typescript
export const TEST_ACCOUNTS = {
  customer: { email: 'test@trizel.ai', password: 'testingpassword', accountName: 'Malvinscm' },
  superAdmin: { email: 'superadmin@trizel.ai', password: 'testingpassword' },
  shipper: { email: 'admin@ksheera.com', password: 'testingpassword', accountName: 'Ksheera Impex' },
  vendor: { email: 'toll_admin@toll.com.au', password: 'testingpassword', accountName: 'Toll Group' },
  lspCustomer: { email: 'admin@anugarments.com', password: 'testingpassword', accountName: 'Anu Garments' },
};
```

## Coverage

**Requirements (configured in `apps/web/vitest.config.ts`):**
- Lines: 80%
- Functions: 80%
- Branches: 80%
- Statements: 80%

**Coverage Reporters:** text, json, html, lcov

**Exclusions from coverage:**
- `node_modules/`
- `test/`
- `**/*.d.ts`
- `**/*.config.*`
- `**/mockData/*`
- `.next/**`
- `coverage/**`

**View Coverage:**
```bash
pnpm --filter web test:coverage
# HTML report generated in coverage/ directory
```

## Test Types

**Unit Tests (majority):**
- Pure function testing: validation logic, calculations, schema parsing
- Located in `_lib/__tests__/` and `_lib/server/__tests__/`
- Key areas tested:
  - `apps/web/app/home/[account]/invoices/_lib/__tests__/` - Validation, tolerance, charge matching
  - `apps/web/app/home/[account]/rate-cards/_lib/__tests__/` - Rate card parsing, validation, currency
  - `apps/web/lib/invoices/__tests__/` - Invoice chain calculations
  - `apps/web/lib/rate-cards/__tests__/` - Markup calculations
  - `apps/web/lib/billing/__tests__/` - Usage calculations
  - `packages/features/team-accounts/src/server/services/__tests__/` - Lane precedence, tolerance

**Component Tests:**
- React component rendering with `@testing-library/react`
- Located in `_components/__tests__/`
- Key areas:
  - `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/` - Invoice detail views
  - `apps/web/app/home/[account]/rate-cards/_components/__tests__/` - Rate card UI
  - `apps/web/app/(marketing)/pricing/_components/__tests__/` - Pricing card

**E2E Tests (`apps/e2e/tests/`):**
- Sequential business flow tests (numbered):
  - `00-verify-totp-working.spec.ts` - TOTP verification baseline
  - `01-super-admin-creates-shipper.spec.ts` - Admin account creation
  - `02-shipper-invites-vendor.spec.ts` - Invitation flow
  - `03-vendor-creates-lsp-account.spec.ts` - LSP creation
  - `04-lsp-invites-customer.spec.ts` - Customer invitation
  - `05-customer-creates-shipper-account.spec.ts` - Shipper creation
  - `06-invoice-validation-flow.spec.ts` - Invoice validation
  - `08-rate-card-approval-flow.spec.ts` - Rate card approval
- Feature tests: `authentication/`, `team-accounts/`, `admin/`, `subcontractors/`
- Health check: `healthcheck.spec.ts`

**Database Tests (`apps/web/supabase/tests/database/`):**
- pgTAP SQL tests for schema integrity and RLS
- Tests: `schema.test.sql`, `memberships.test.sql`, `account-permissions.test.sql`, `storage.test.sql`
- Pattern: `BEGIN; ... SELECT * FROM finish(); ROLLBACK;`

## E2E Helpers

**TestHelpers class (`apps/e2e/tests/utils/test-helpers.ts`):**
- `loginWithTOTP(email, password)` - Full login with TOTP verification
- `loginAsSuperAdmin()` - Login and navigate to admin
- `waitForToast(pattern)` - Wait for toast notification

**MailpitHelper (`apps/e2e/tests/utils/mailpit.ts`):**
- Email verification for invitation flows

**Page Objects (`apps/e2e/tests/utils/`):**
- `billing.po.ts` - Billing page interactions
- `otp.po.ts` - OTP verification interactions
- `stripe.po.ts` - Stripe checkout interactions

**Global Setup (`apps/e2e/tests/setup/global-setup.ts`):**
- Sets `NODE_ENV=test`
- Configures MAILPIT_URL and TOTP_SECRET
- Creates screenshots directory
- Checks service readiness (web app, Supabase, Mailpit)

**Playwright Configuration:**
- `testIdAttribute: 'data-test'` - Use `data-test` attribute for selectors
- Global setup/teardown scripts
- Optional web server auto-start via `PLAYWRIGHT_SERVER_COMMAND`
- Conditional test suites via env vars: `ENABLE_BILLING_TESTS`, `ENABLE_TEAM_ACCOUNT_TESTS`

## Common Patterns

**Async Testing:**
```typescript
it('should handle async operations', async () => {
  const result = await asyncFunction(input);
  expect(result.success).toBe(true);
});
```

**Error Testing:**
```typescript
it('should throw on invalid input', () => {
  expect(() => functionUnderTest(badInput)).toThrow();
});
```

**Schema Validation Testing:**
```typescript
it('should validate schema with all enhanced fields', () => {
  const result = EnhancedExtractedDataSchema.safeParse(validData);
  expect(result.success).toBe(true);
});

it('should reject invalid data', () => {
  const result = EnhancedExtractedDataSchema.safeParse(invalidData);
  expect(result.success).toBe(false);
});
```

**Numeric Precision Testing:**
```typescript
expect(result.percentDiff).toBeCloseTo(3, 1);  // 1 decimal precision
expect(result.fixedDiff).toBe(6);                // Exact match for integers
```

**Component Presence/Absence Testing:**
```typescript
// Element should be present
expect(screen.getByText(/Tax Amount/i)).toBeInTheDocument();

// Element should NOT be present
expect(screen.queryByText(/Tax Amount/i)).not.toBeInTheDocument();

// Container empty check
const { container } = render(<Component prop={null} />);
expect(container.innerHTML).toBe('');
```

**Database Test Pattern (pgTAP):**
```sql
BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';
select no_plan();

-- Schema existence
select has_table('public', 'accounts', 'accounts table should exist');

-- RLS enabled
select tests.rls_enabled('public', 'accounts');

-- Role-based access
set role authenticated;
select ok(public.get_config() is not null), 'should be accessible';

SELECT * FROM finish();
ROLLBACK;
```

---

*Testing analysis: 2026-03-25*
