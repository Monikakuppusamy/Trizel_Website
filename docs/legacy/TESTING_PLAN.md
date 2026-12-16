# Comprehensive Testing Plan for Trizel Platform

## Overview

This document outlines a comprehensive testing strategy for all features implemented in the Trizel platform, covering unit tests, integration tests, and end-to-end (E2E) tests.

## Testing Philosophy

1. **Unit Tests**: Test individual functions, utilities, and business logic in isolation
2. **Integration Tests**: Test API routes, database operations, and service integrations
3. **E2E Tests**: Test complete user workflows and feature interactions
4. **Component Tests**: Test React components in isolation

## Feature Testing Matrix

### 1. Pricing System

#### Unit Tests
- [ ] Pricing tier calculations
- [ ] Pricing tier filtering logic
- [ ] Price formatting utilities
- [ ] Subscription tier matching logic

#### Integration Tests
- [ ] API: Create/update pricing tiers
- [ ] API: Fetch pricing by role
- [ ] Database: Pricing tier CRUD operations
- [ ] Subscription creation with correct pricing

#### E2E Tests
- [ ] Super admin pricing management workflow
- [ ] Public pricing page display
- [ ] Role-based pricing visibility
- [ ] Subscription upgrade/downgrade flow

### 2. Account Upgrade System (Customer to Shipper/LSP)

#### Unit Tests
- [ ] Application validation logic
- [ ] Document upload validators
- [ ] Application status transitions
- [ ] Notification message builders

#### Integration Tests
- [ ] API: Submit application
- [ ] API: Upload documents
- [ ] API: Approve/reject application
- [ ] Database: Application state management
- [ ] Email notification sending

#### E2E Tests
- [ ] Complete customer to shipper upgrade flow
- [ ] Document upload and management
- [ ] Super admin approval workflow
- [ ] Application status tracking
- [ ] Email notification verification

### 3. Usage Tracking and Billing

#### Unit Tests
- [ ] Usage calculation algorithms
- [ ] Billing cycle calculations
- [ ] Alert threshold logic
- [ ] Usage aggregation functions

#### Integration Tests
- [ ] API: Record usage events
- [ ] API: Fetch usage statistics
- [ ] Database: Usage tracking triggers
- [ ] Webhook: Usage limit alerts
- [ ] Billing integration for usage-based charges

#### E2E Tests
- [ ] User usage dashboard
- [ ] Admin usage monitoring
- [ ] Usage alert configuration
- [ ] Billing based on usage
- [ ] Usage report generation

### 4. LSP-to-LSP Subcontractor System

#### Unit Tests
- [ ] Markup calculation logic
- [ ] Rate card aggregation algorithms
- [ ] Invoice chain calculations
- [ ] Invitation token generation
- [ ] Relationship validation rules

#### Integration Tests
- [ ] API: Send subcontractor invitation
- [ ] API: Accept/reject invitation
- [ ] API: Update markup percentage
- [ ] API: Import rate cards with markup
- [ ] Database: Subcontractor relationship management
- [ ] Email: Invitation notifications
- [ ] Webhook: Subcontractor invitation email

#### E2E Tests
- [ ] Complete subcontractor invitation flow
- [ ] Subcontractor onboarding process
- [ ] Rate card submission as subcontractor
- [ ] Rate card import with markup
- [ ] Multi-tier invoice creation
- [ ] Subcontractor profile and metrics viewing
- [ ] Email invitation verification

### 5. Rate Card System

#### Unit Tests
- [ ] Rate card ID generation
- [ ] Rate validation logic
- [ ] Effective date calculations
- [ ] Charge code validations

#### Integration Tests
- [ ] API: Create/update rate cards
- [ ] API: Submit for approval
- [ ] API: Approve/reject rate cards
- [ ] Database: Rate card versioning
- [ ] Search: Rate card filtering

#### E2E Tests
- [ ] Rate card creation workflow
- [ ] Rate card approval process
- [ ] Rate card search and filtering
- [ ] Vendor rate card submission
- [ ] Subcontractor rate card submission

### 6. Invoice Management

#### Unit Tests
- [ ] Invoice calculation logic
- [ ] Line item validations
- [ ] Currency conversion logic
- [ ] Validation rule engine

#### Integration Tests
- [ ] API: Create/update invoices
- [ ] API: Invoice validation
- [ ] Database: Invoice audit trail
- [ ] Email: Invoice notifications

#### E2E Tests
- [ ] Invoice creation and editing
- [ ] Invoice validation workflow
- [ ] Invoice approval process
- [ ] Multi-tier invoice chain viewing
- [ ] Invoice comment system

## Testing Infrastructure Setup

### 1. Unit Testing Setup

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    coverage: {
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'test/'],
      threshold: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80
      }
    }
  },
  resolve: {
    alias: {
      '~': resolve(__dirname, './'),
      '@kit': resolve(__dirname, '../../packages')
    }
  }
});
```

### 2. Test Utilities

```typescript
// test/utils/test-utils.ts
import { createMockSupabaseClient } from './supabase-mock';
import { createMockUser } from './user-mock';
import { createMockAccount } from './account-mock';

export * from './supabase-mock';
export * from './user-mock';
export * from './account-mock';
```

### 3. Component Testing

```typescript
// test/utils/render.tsx
import { render } from '@testing-library/react';
import { Provider } from './test-providers';

export function renderWithProviders(ui: React.ReactElement, options = {}) {
  return render(ui, { wrapper: Provider, ...options });
}
```

## Test Data Management

### 1. Test Fixtures

```typescript
// test/fixtures/index.ts
export * from './pricing-tiers';
export * from './accounts';
export * from './rate-cards';
export * from './invoices';
export * from './subcontractor-relationships';
```

### 2. Database Seeding for Tests

```sql
-- test/seeds/test-data.sql
-- Minimal test data for isolated testing
INSERT INTO auth.users (id, email) VALUES 
  ('test-user-1', 'test@example.com'),
  ('test-admin', 'admin@example.com');
```

## E2E Test Patterns

### 1. Page Object Pattern Enhancement

```typescript
// apps/e2e/tests/subcontractors/subcontractors.po.ts
export class SubcontractorsPage {
  constructor(private page: Page) {}

  async inviteSubcontractor(email: string, company: string, markup: number) {
    await this.page.getByRole('button', { name: 'Invite Subcontractor' }).click();
    await this.page.getByLabel('Email Address').fill(email);
    await this.page.getByLabel('Company Name').fill(company);
    await this.page.getByLabel('Markup Percentage').fill(markup.toString());
    await this.page.getByRole('button', { name: 'Send Invitation' }).click();
  }

  async verifyInvitationSent(email: string) {
    await expect(this.page.getByText(`Invitation sent to ${email}`)).toBeVisible();
  }
}
```

### 2. Test Data Cleanup

```typescript
// apps/e2e/tests/utils/cleanup.ts
export async function cleanupTestData(supabase: SupabaseClient, prefix: string) {
  // Clean up test accounts
  await supabase
    .from('accounts')
    .delete()
    .like('name', `${prefix}%`);
  
  // Clean up test users
  await supabase
    .from('auth.users')
    .delete()
    .like('email', `${prefix}%@test.com`);
}
```

## CI/CD Integration

### GitHub Actions Workflow

```yaml
# .github/workflows/test.yml
name: Test Suite

on: [push, pull_request]

jobs:
  unit-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: pnpm install
      - run: pnpm test:unit
      - uses: codecov/codecov-action@v3

  integration-tests:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: supabase/postgres
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: pnpm install
      - run: pnpm test:integration

  e2e-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: pnpm install
      - run: pnpm playwright install
      - run: pnpm test:e2e
```

## Test Execution Plan

### Phase 1: Foundation (Week 1)
1. Set up Vitest configuration
2. Create test utilities and mocks
3. Set up component testing
4. Configure code coverage

### Phase 2: Unit Tests (Week 2-3)
1. Test all utility functions
2. Test business logic modules
3. Test React hooks
4. Test validation logic

### Phase 3: Integration Tests (Week 3-4)
1. Test API routes
2. Test database operations
3. Test external service integrations
4. Test webhook handlers

### Phase 4: E2E Tests (Week 4-5)
1. Enhance existing E2E tests
2. Add tests for new features
3. Test complete user workflows
4. Test error scenarios

### Phase 5: Performance & Security (Week 6)
1. Add performance tests
2. Add security tests
3. Load testing for critical paths
4. Accessibility testing

## Test Metrics and Goals

### Coverage Goals
- Unit Tests: 85% coverage
- Integration Tests: 75% coverage
- E2E Tests: Critical user paths 100%

### Performance Goals
- Unit Tests: < 5 seconds total
- Integration Tests: < 30 seconds total
- E2E Tests: < 5 minutes total

### Quality Gates
- No merge without tests
- Failing tests block deployment
- Coverage must not decrease
- All critical paths must have E2E tests

## Testing Best Practices

1. **Test Naming**: Use descriptive names that explain what is being tested
2. **Test Isolation**: Each test should be independent
3. **Test Data**: Use factories for consistent test data
4. **Assertions**: Test behavior, not implementation
5. **Mocking**: Mock external dependencies, not internal modules
6. **Error Cases**: Always test error scenarios
7. **Performance**: Keep tests fast
8. **Documentation**: Document complex test scenarios

## Monitoring and Reporting

1. **Test Dashboard**: Set up test result visualization
2. **Coverage Reports**: Publish coverage reports
3. **Performance Tracking**: Monitor test execution time
4. **Failure Analysis**: Track and analyze test failures
5. **Test Health**: Regular test suite maintenance