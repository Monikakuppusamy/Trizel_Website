# Task Breakdown: AI Token Usage Tracking

## Overview
Total Tasks: ~40 tasks across 6 task groups

## Task List

### Database Layer

#### Task Group 1: Database Schema and Migrations
**Dependencies:** None

- [x] 1.0 Complete database layer for AI token tracking
  - [x] 1.1 Write 4-6 focused tests for token usage tracking functionality
    - Test: Insert token usage record with all required fields
    - Test: Aggregate token usage by account and period
    - Test: RLS policy prevents unauthorized access
    - Test: API key encryption/decryption functions
    - Limit to 4-6 highly focused tests maximum
    - Test only critical behaviors (data insertion, aggregation, security)
  - [x] 1.2 Create `ai_provider` enum type with values: gemini, claude, openai
    - Add to schema file: `apps/web/supabase/schemas/XX-ai-token-tracking.sql`
    - Make enum extensible for future providers
    - Follow pattern from existing enums in `01-enums.sql`
  - [x] 1.3 Add token metrics to `usage_metric_type` enum
    - Add: `ai_input_tokens`, `ai_output_tokens`, `ai_total_tokens`
    - Use `ALTER TYPE` to add values (don't recreate enum)
    - Follow pattern from existing usage metric types
  - [x] 1.4 Create `ai_token_usage` table for detailed per-invoice tracking
    - Fields: id, invoice_id (FK), account_id (FK), provider (enum), input_tokens, output_tokens, total_tokens, model_name, processing_timestamp, status, source, uses_custom_api_key (boolean), created_at
    - Add indexes: account_id, invoice_id, provider, processing_timestamp
    - Foreign keys: invoice_id → invoices(id), account_id → accounts(id)
    - Follow pattern from existing usage tracking tables
  - [x] 1.5 Create `ai_provider_api_keys` table for encrypted API key storage
    - Fields: id, account_id (FK), provider (enum), encrypted_api_key (jsonb with pgsodium encryption), is_active, created_at, updated_at, created_by (FK to auth.users)
    - Add indexes: account_id, provider, (account_id, provider) unique constraint
    - Use pgsodium encryption pattern from `20250712001000_add_lsp_profile_encryption.sql`
    - Create encryption/decryption functions similar to banking details pattern
  - [x] 1.6 Enable RLS on `ai_token_usage` table
    - Policy: Account owners/admins can view their account's data
    - Policy: Super admins can view all accounts' data
    - Use `public.has_role_on_account()` helper function
    - Follow RLS patterns from existing tables
  - [x] 1.7 Enable RLS on `ai_provider_api_keys` table
    - Policy: Account owners/admins can view their account's keys (masked)
    - Policy: Super admins can view/manage all accounts' keys
    - Prevent team admins from modifying keys (super admin only)
    - Use `public.is_super_admin()` helper function
  - [x] 1.8 Create database function to aggregate token usage into `usage_tracking`
    - Function: `aggregate_ai_token_usage(account_id, period_start, period_end)`
    - Aggregate from `ai_token_usage` to `usage_tracking` for billing periods
    - Support optional provider filtering
    - Follow pattern from existing aggregation functions
  - [x] 1.9 Create migration file using `supabase migration new`
    - Ask user to run: `pnpm --filter web supabase migration new create_ai_token_tracking`
    - Write all schema changes into migration file
    - Include enum additions, table creation, RLS policies, functions
  - [x] 1.10 Apply migration and generate types
    - Ask user to run: `pnpm --filter web supabase migrations up`
    - Ask user to run: `pnpm supabase:web:typegen`
    - Verify types are generated correctly
  - [x] 1.11 Ensure database layer tests pass
    - Run ONLY the 4-6 tests written in 1.1
    - Verify migrations run successfully
    - Verify RLS policies work correctly
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 4-6 tests written in 1.1 pass
- All tables created with proper indexes and foreign keys
- RLS policies enforce proper access control
- Encryption functions work for API keys
- Aggregation function correctly sums token usage
- Migrations run successfully without errors
- TypeScript types generated correctly

### Backend/Edge Functions Layer

#### Task Group 2: Provider Abstraction and Token Extraction
**Dependencies:** Task Group 1

- [x] 2.0 Complete provider abstraction layer
  - [x] 2.1 Write 4-6 focused tests for token extraction
    - Test: GeminiTokenExtractor extracts tokens correctly
    - Test: TokenExtractor interface implementation
    - Test: Provider factory returns correct extractor
    - Test: Fallback to platform key when account key not found
    - Limit to 4-6 highly focused tests maximum
  - [x] 2.2 Create `TokenExtractor` interface
    - Location: `packages/token-usage/src/lib/token-extractors/types.ts`
    - Interface methods: `extractTokens(response)`, `getProvider()`
    - Return type: `{ inputTokens, outputTokens, totalTokens } | null`
  - [x] 2.3 Create `GeminiTokenExtractor` class
    - Extract from `usageMetadata.promptTokenCount`, `candidatesTokenCount`, `totalTokenCount`
    - Handle missing or malformed response data
    - Return null if extraction fails
  - [x] 2.4 Create `TokenExtractorFactory` class
    - Registry pattern similar to billing provider pattern
    - Register extractors: `register(provider, extractor)`
    - Get extractor: `getExtractor(provider)`
    - Location: `packages/token-usage/src/lib/token-extractors/factory.ts`
  - [x] 2.5 Create API key resolution service
    - Function: `resolveApiKey(accountId, provider)` 
    - Priority: 1) Account-specific key from `ai_provider_api_keys`, 2) Platform key from env
    - Decrypt account keys using pgsodium functions
    - Location: `packages/token-usage/src/lib/api-key-resolver.ts`
  - [x] 2.6 Update `process-invoice` Edge Function to extract and store tokens
    - After successful Gemini API call, extract `usageMetadata` from response
    - Use `GeminiTokenExtractor` to get token counts
    - Resolve API key (account-specific or platform)
    - Store token usage in `ai_token_usage` table with `uses_custom_api_key` flag
    - Handle errors gracefully (track tokens even if JSON parsing fails)
  - [x] 2.7 Update `process-incoming-emails` Edge Function to extract and store tokens
    - Similar to 2.6 but for email-based invoice processing
    - Extract tokens from Gemini response
    - Store with source='email'
  - [x] 2.8 Ensure backend tests pass
    - Run ONLY the 4-6 tests written in 2.1
    - Verify token extraction works correctly
    - Verify API key resolution works
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 4-6 tests written in 2.1 pass
- TokenExtractor interface properly defined
- GeminiTokenExtractor correctly extracts tokens from API response
- Factory pattern works for provider selection
- API key resolution prioritizes account keys over platform keys
- Edge Functions store token usage after successful API calls
- Token usage tracked even if JSON parsing fails (as long as API call succeeded)

### API Layer

#### Task Group 3: API Endpoints for Token Usage Data
**Dependencies:** Task Group 1, Task Group 2

- [x] 3.0 Complete API endpoints for token usage
  - [x] 3.1 Write 4-6 focused tests for API endpoints
    - Test: GET /api/token-usage/[accountId] returns current usage
    - Test: GET /api/token-usage/[accountId]/history returns historical data
    - Test: Authorization prevents unauthorized access
    - Test: Super admin can access any account's data
    - Limit to 4-6 highly focused tests maximum
  - [x] 3.2 Create `/api/token-usage/[accountId]/route.ts` for current period usage
    - Use `enhanceRouteHandler` pattern from `@kit/next/routes`
    - Support time range query param: 24h, week, month
    - Return: current usage, previous period comparison, breakdown by input/output
    - Authorization: Account owners/admins for their account, super admins for any account
  - [x] 3.3 Create `/api/token-usage/[accountId]/history/route.ts` for historical data
    - Support period query param: month, year, all
    - Support provider filter query param (optional)
    - Return paginated results with monthly/yearly breakdown
    - Include provider breakdown in response
  - [x] 3.4 Create `/api/token-usage/[accountId]/details/route.ts` for per-invoice breakdown
    - Support filters: dateFrom, dateTo, invoiceId, provider (all optional)
    - Return paginated per-invoice token usage records
    - Include invoice metadata in response
  - [x] 3.5 Create `/api/token-usage/[accountId]/export/route.ts` for data export
    - Support format query param: csv, excel, json
    - Support same filters as details endpoint
    - Return Blob with appropriate content-type headers
    - Use existing export patterns from codebase
  - [x] 3.6 Ensure API layer tests pass
    - Run ONLY the 4-6 tests written in 3.1
    - Verify all endpoints return correct data
    - Verify authorization works correctly
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 4-6 tests written in 3.1 pass
- All API endpoints return correct data structures
- Proper authorization enforced (account owners see own data, super admins see all)
- Pagination works for large datasets
- Export functionality generates correct file formats
- Error handling returns appropriate status codes

### Component Package

#### Task Group 4: @kit/token-usage Package
**Dependencies:** Task Group 3

- [x] 4.0 Complete @kit/token-usage package
  - [ ] 4.1 Write 4-6 focused tests for token usage components
    - Test: TokenUsageWidget renders with data
    - Test: TokenUsageDetails shows historical data
    - Test: Provider filtering works correctly
    - Test: Export functionality generates files
    - Limit to 4-6 highly focused tests maximum
  - [x] 4.2 Create package structure in `packages/token-usage/`
    - Set up package.json with proper dependencies
    - Configure tsconfig.json
    - Create src/ directory structure: components/, hooks/, lib/
  - [x] 4.3 Create `TokenUsageWidget` component
    - Props: accountId?, showDetailsButton?, timeRange?, adminView?
    - Display: total tokens, line chart, breakdown by input/output, comparison, time selector
    - Include "View More" button that navigates to details view
    - Use recharts for line chart (already in codebase)
    - Follow "My Campaigns" widget style from mockup
  - [ ] 4.4 Create `TokenUsageDetails` component
    - Props: accountId?, adminView?, initialTimeRange?
    - Display: historical data by months/years, per-invoice table, trends charts, export button
    - Support provider filtering (show all or filter by provider)
    - Include filters and pagination for large datasets
  - [ ] 4.5 Create `TokenUsageCard` component
    - Props: type, value, limit?, period, change?
    - Display single metric with progress bar and percentage change
    - Color coding: Blue (input), Green (output), Purple (total)
  - [ ] 4.6 Create `TokenUsageChart` component
    - Props: data, timeRange, showBreakdown?
    - Line chart using recharts with multiple series (input, output, total)
    - Tooltips with detailed information
    - Responsive design
  - [x] 4.7 Create hooks: `useTokenUsage`, `useTokenUsageHistory`, `useTokenUsageDetails`
    - Use `useQuery` from `@tanstack/react-query`
    - Fetch data from API endpoints created in Task Group 3
    - Handle loading and error states
    - Support refetch intervals for real-time updates
  - [x] 4.8 Create API functions in `lib/token-usage-api.ts`
    - Functions: `getTokenUsage()`, `getTokenUsageHistory()`, `getTokenUsageDetails()`, `exportTokenUsage()`
    - Use fetch API to call route handlers
    - Handle errors and return typed responses
  - [x] 4.9 Create utility functions in `lib/token-usage-utils.ts`
    - Formatting: `formatTokenCount()`, `formatCurrency()`, `calculatePercentageChange()`
    - Calculations: `aggregateByProvider()`, `filterByDateRange()`
  - [x] 4.10 Create TypeScript types in `lib/token-usage-types.ts`
    - Types: `TokenUsageSummary`, `TokenUsageHistory`, `TokenUsageDetails`, `TokenUsageDataPoint`
    - Infer types from database where possible using `Tables<'ai_token_usage'>`
  - [x] 4.11 Export all components and hooks from `index.ts`
    - Make package usable: `import { TokenUsageWidget } from '@kit/token-usage'`
  - [ ] 4.12 Ensure component package tests pass
    - Run ONLY the 4-6 tests written in 4.1
    - Verify components render correctly
    - Verify hooks fetch data correctly
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 4-6 tests written in 4.1 pass
- All components render correctly with mock data
- Hooks fetch data from API endpoints
- Package exports work correctly
- Components follow existing UI patterns from codebase
- Responsive design works on mobile/tablet/desktop

### UI Integration

#### Task Group 5: Dashboard and Settings Integration
**Dependencies:** Task Group 4

- [x] 5.0 Complete UI integration
  - [ ] 5.1 Write 4-6 focused tests for UI integration
    - Test: TokenUsageWidget appears in dashboard
    - Test: Token usage cards appear in usage dashboard
    - Test: Super admin can configure API keys
    - Test: Settings page validates API keys
    - Limit to 4-6 highly focused tests maximum
  - [x] 5.2 Add token metrics to `METRIC_CONFIG` in `usage-dashboard.tsx`
    - Add: `ai_input_tokens`, `ai_output_tokens`, `ai_total_tokens`
    - Icons: Zap (input), Sparkles (output), Brain (total)
    - Colors: Blue, Green, Purple
    - Follow existing METRIC_CONFIG pattern
  - [x] 5.3 Add TokenUsageWidget to platform dashboard
    - Location: `apps/web/app/home/[account]/_components/platform-dashboard.tsx`
    - Add to dashboard grid layout
    - Support adminView prop for super admin
  - [ ] 5.4 Add TokenUsageDetails to account usage page
    - Location: `apps/web/app/home/[account]/usage/page.tsx`
    - Accessible via "View More" button from widget
    - Show comprehensive historical data
  - [x] 5.5 Add token usage display to invoice detail view
    - Location: `apps/web/app/home/[account]/invoices/[id]/_components/`
    - Show tokens used for that specific invoice
    - Display: input tokens, output tokens, total tokens, provider, model
  - [ ] 5.6 Create super admin API key settings page
    - Location: `apps/web/app/admin/accounts/[id]/ai-providers/page.tsx`
    - Form: provider dropdown, API key input (masked for existing), test/validate button
    - Server action: `updateAiProviderApiKey` using `enhanceAction`
    - Validation: Test API key by making test call to provider
    - Only accessible to super admins (use `AdminGuard` or permission check)
  - [ ] 5.7 Add "AI Provider Settings" link to admin account management
    - Add navigation link in admin account detail pages
    - Only visible to super admins
  - [ ] 5.8 Integrate token usage into existing `track_usage_event()` function
    - Update function to handle `ai_input_tokens`, `ai_output_tokens`, `ai_total_tokens` metrics
    - Aggregate token usage from `ai_token_usage` table
    - Follow existing usage tracking aggregation patterns
  - [ ] 5.9 Update usage summary RPC functions to include token metrics
    - Update `get_usage_summary` to include token usage
    - Update `get_comprehensive_usage_dashboard` to include token metrics
    - Support optional provider filtering
  - [ ] 5.10 Add token usage to billing cycle calculations
    - Include token metrics in `process_metered_charges()` function
    - Calculate overage charges for token usage
    - Display estimated charges in usage dashboard
  - [ ] 5.11 Ensure UI integration tests pass
    - Run ONLY the 4-6 tests written in 5.1
    - Verify widgets appear in correct locations
    - Verify super admin settings page works
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 4-6 tests written in 5.1 pass
- TokenUsageWidget appears in platform dashboard
- Token usage cards appear in usage dashboard alongside other metrics
- TokenUsageDetails page shows historical data correctly
- Invoice detail view shows token usage per invoice
- Super admin can configure API keys for accounts
- API key validation works correctly
- Token usage integrated into billing calculations

### Testing

#### Task Group 6: Test Review & Gap Analysis
**Dependencies:** Task Groups 1-5

- [ ] 6.0 Review existing tests and fill critical gaps only
  - [ ] 6.1 Review tests from Task Groups 1-5
    - Review the 4-6 tests written by database-engineer (Task 1.1)
    - Review the 4-6 tests written by backend-engineer (Task 2.1)
    - Review the 4-6 tests written by api-engineer (Task 3.1)
    - Review the 4-6 tests written by component-developer (Task 4.1)
    - Review the 4-6 tests written by ui-developer (Task 5.1)
    - Total existing tests: approximately 20-30 tests
  - [ ] 6.2 Analyze test coverage gaps for THIS feature only
    - Identify critical user workflows that lack test coverage
    - Focus ONLY on gaps related to this spec's feature requirements
    - Do NOT assess entire application test coverage
    - Prioritize end-to-end workflows over unit test gaps
  - [ ] 6.3 Write up to 10 additional strategic tests maximum
    - Add maximum of 10 new tests to fill identified critical gaps
    - Focus on integration points: Edge Function → Database → API → UI
    - Test end-to-end: Invoice processing → Token extraction → Storage → Display
    - Test super admin API key configuration workflow
    - Do NOT write comprehensive coverage for all scenarios
    - Skip edge cases, performance tests, and accessibility tests unless business-critical
  - [ ] 6.4 Run feature-specific tests only
    - Run ONLY tests related to this spec's feature (tests from 1.1, 2.1, 3.1, 4.1, 5.1, and 6.3)
    - Expected total: approximately 30-40 tests maximum
    - Do NOT run the entire application test suite
    - Verify critical workflows pass

**Acceptance Criteria:**
- All feature-specific tests pass (approximately 30-40 tests total)
- Critical user workflows for this feature are covered
- No more than 10 additional tests added when filling in testing gaps
- Testing focused exclusively on this spec's feature requirements
- End-to-end workflow tested: Invoice upload → Processing → Token tracking → Display

## Execution Order

Recommended implementation sequence:
1. Database Layer (Task Group 1) - Foundation for all other work
2. Backend/Edge Functions Layer (Task Group 2) - Token extraction and storage
3. API Layer (Task Group 3) - Data access endpoints
4. Component Package (Task Group 4) - Reusable UI components
5. UI Integration (Task Group 5) - Dashboard and settings integration
6. Test Review & Gap Analysis (Task Group 6) - Final testing and validation

## Important Notes

- **Migration Commands**: Always use `supabase migration new` and `supabase migrations up` - NEVER use `supabase db reset` or `supabase db push`
- **Provider Extensibility**: Design all code to support future providers (Claude, OpenAI) without architectural changes
- **Security**: API keys must be encrypted using pgsodium, never exposed in API responses
- **Access Control**: Super admin only for API key configuration - team admins cannot modify keys
- **Billing**: Trizel always bills clients for token usage regardless of which API key is used

