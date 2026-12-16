# Specification: AI Token Usage Tracking

## Goal
Track AI provider token consumption (input and output tokens) per account/client for invoice extraction tasks to enable usage-based billing and payment plans. System must be provider-agnostic to support Gemini, Claude, OpenAI, and future AI providers without architectural changes.

## User Stories
- As a Trizel administrator, I want to track AI token usage per client account across all providers (Gemini, Claude, OpenAI) so that I can implement usage-based billing and payment plans regardless of which AI provider is used
- As an account owner, I want to view my account's AI token usage with historical data by months and years so that I can understand and optimize my usage patterns across different AI providers
- As a super admin, I want to view token usage across all accounts and providers so that I can monitor platform-wide AI costs and usage trends
- As a super admin, I want to configure dedicated API keys for high-usage client accounts so that I can isolate usage per client in provider dashboards and optimize Trizel's billing costs through better usage tracking and organization

## Specific Requirements

**Database Schema for Token Tracking**
- Create `ai_token_usage` table for detailed per-invoice token tracking with fields: invoice_id, account_id, provider (enum: gemini, claude, openai), input_tokens, output_tokens, total_tokens, model_name, processing_timestamp, status, source, uses_custom_api_key (boolean to track if client's own key was used)
- Add `ai_input_tokens`, `ai_output_tokens`, and `ai_total_tokens` to `usage_metric_type` enum (provider-agnostic metrics)
- Create `ai_provider` enum type with values: gemini, claude, openai (extensible for future providers)
- Create `ai_provider_api_keys` table for storing encrypted API keys per account with fields: account_id, provider, encrypted_api_key (using pgsodium encryption), is_active, created_at, updated_at, created_by
- Extend `usage_tracking` table to aggregate token usage for billing periods (daily/monthly) across all providers or filtered by provider
- Enable RLS on `ai_token_usage` and `ai_provider_api_keys` tables with policies allowing account owners/admins to view their account's data and super admins to view all accounts
- Create database functions to aggregate token usage from detailed table into `usage_tracking` for billing calculations, with optional provider filtering

**Provider-Agnostic Token Extraction**
- Create token extraction abstraction layer with provider-specific extractors: `GeminiTokenExtractor`, `ClaudeTokenExtractor`, `OpenAITokenExtractor` implementing common `TokenExtractor` interface
- Extract tokens from API responses in `process-invoice` and `process-incoming-emails` Edge Functions after successful API call using appropriate extractor based on configured provider
- Gemini extractor: Extract from `usageMetadata.promptTokenCount`, `candidatesTokenCount`, `totalTokenCount`
- Claude extractor: Extract from response metadata (structure TBD when implemented)
- OpenAI extractor: Extract from response usage object (structure TBD when implemented)
- Store token usage even if JSON parsing fails (as long as API call succeeded)
- Store metadata: invoice_id, account_id, provider, model_name (e.g., "gemini-2.5-flash", "claude-3-opus", "gpt-4"), timestamp, processing status, source (direct_upload/email), uses_custom_api_key
- Provider selection can be configured per account or globally via config table

**API Key Management (Per-Account API Keys - Super Admin Only)**
- Create `ai_provider_api_keys` table with encrypted storage using pgsodium (similar to LSP banking details encryption pattern)
- **Super admin only**: Only super admins can configure API keys for client accounts - team admins/clients cannot add or override API keys
- **Purpose**: Enable usage isolation and cost optimization - super admin can register separate API keys with providers for high-usage clients to monitor usage per client in provider dashboards and reduce Trizel's billing costs through better usage tracking and organization
- Support per-account API key configuration by super admin: super admin can configure dedicated API keys for specific accounts (Gemini, Claude, or OpenAI) for better usage tracking and cost management
- API key lookup priority: 1) Account-specific key (if configured by super admin), 2) Platform default key (from environment variables)
- **Billing behavior**: Trizel still tracks and bills clients for token usage regardless of which API key is used - separate API keys are for Trizel's cost optimization and usage isolation, not for changing billing to clients
- API key validation: Validate API keys when saved by making test API call to verify key works
- Super admin UI: Add ability to configure API keys for any account in admin panel (`/admin/accounts/[id]/ai-providers`) - only accessible to super admins
- Security: Encrypt API keys at rest using pgsodium, never expose keys in API responses, only show masked keys (last 4 characters) in UI
- Key rotation: Support updating API keys with validation, track key history for audit purposes (super admin only)
- Fallback behavior: If account key fails or is invalid, fall back to platform key and log the failure

**Reusable Token Usage Component Package**
- Create `@kit/token-usage` package in `packages/token-usage/` with components: TokenUsageWidget, TokenUsageCard, TokenUsageChart, TokenUsageDetails, TokenUsageBreakdown
- TokenUsageWidget displays overview with total tokens, line chart over time, breakdown by input/output, comparison to previous period, time period selector (24h/Week/Month), and "View More" button
- TokenUsageDetails component shows comprehensive historical data by months and years, per-invoice breakdown table, trends/analytics charts, and export functionality (CSV/Excel/JSON)
- Support `adminView` prop for super admin access to view any account's token usage
- Use existing patterns from `usage-dashboard.tsx` for card styling, progress bars, and metric display

**Integration with Existing Usage Tracking**
- Add token metrics to `METRIC_CONFIG` in `usage-dashboard.tsx` following existing pattern with icons, labels, units, and colors (provider-agnostic labels like "AI Input Tokens" not "Gemini Tokens")
- Integrate token usage into existing `track_usage_event()` function for automatic aggregation across all providers
- Include token usage in billing cycle calculations and overage charge computations (aggregated across providers or per-provider if needed)
- Add token usage to usage summary RPC functions (`get_usage_summary`, `get_comprehensive_usage_dashboard`) with optional provider filtering
- Follow existing usage tracking patterns: real-time events → aggregated tracking → billing calculations
- Support provider breakdown in UI (show total tokens with ability to drill down by provider: Gemini, Claude, OpenAI)

**API Endpoints for Token Usage Data**
- Create `/api/token-usage/[accountId]` route handler for fetching current period usage with time range support
- Create `/api/token-usage/[accountId]/history` route handler for historical data (months/years) with pagination
- Create `/api/token-usage/[accountId]/details` route handler for per-invoice breakdown with filters (date range, invoice_id)
- Create `/api/token-usage/[accountId]/export` route handler for exporting data in multiple formats
- Use `enhanceRouteHandler` pattern from `@kit/next/routes` with proper authentication and authorization checks

**Dashboard Integration**
- Add TokenUsageWidget to platform dashboard (`platform-dashboard.tsx`) in dashboard grid layout
- Add token usage cards to existing usage dashboard (`usage-dashboard.tsx`) alongside other metrics
- Add TokenUsageDetails view to account usage page (`usage/page.tsx`) accessible via "View More" button
- Add token usage display to invoice detail view showing tokens used for that specific invoice
- Support super admin view in admin panel with account selector for viewing any account's token usage

**AI Provider Settings UI (Super Admin Only)**
- Create settings page at `/admin/accounts/[id]/ai-providers` for super admins to configure API keys for client accounts
- Add "AI Provider Settings" link to admin account management pages (not in team account settings - team admins cannot access)
- Settings page shows: provider selection dropdown, API key input fields (masked for existing keys), test/validate button, active status indicator, usage statistics from provider dashboard
- Use existing admin settings page patterns for layout and form handling
- Show indicator in usage dashboard when account is using dedicated API key vs platform key (for super admin visibility)
- Display usage metrics from provider's dashboard if available (for cost monitoring)

**Billing Integration**
- Include token usage in monthly billing cycles with soft limits and overage charges
- Add token usage limits to pricing tier configuration with separate pricing/rates from other metrics
- Calculate overage charges when token usage exceeds plan limits using existing metered billing system
- Display estimated charges for token overage in usage dashboard following existing overage display patterns
- **Per-Account API Key Billing**: Accounts using dedicated API keys (configured by super admin) are still billed by Trizel for token usage - the separate API key is for Trizel's usage isolation and cost optimization, not for changing billing to clients

## Visual Design

**No visual mockups provided**
- TokenUsageWidget follows "My Campaigns" widget style from dashboard mockup with overview section, line chart, breakdown, and comparison metrics
- Token usage cards match existing usage metric card design with progress bars, limits, and percentage indicators
- TokenUsageDetails page uses table layout for monthly/yearly breakdown and per-invoice data with filters and pagination
- Charts use recharts library (already in codebase) with responsive design matching existing chart components

## Existing Code to Leverage

**Usage Dashboard Component (`apps/web/app/home/[account]/billing/_components/usage-dashboard.tsx`)**
- Existing `METRIC_CONFIG` pattern for defining metrics with icons, labels, units, and colors
- Card-based display with progress bars showing usage vs limits
- Overage charge calculation and display logic
- `useQuery` hook pattern for fetching usage data with automatic refresh

**Usage Tracking System (`apps/web/supabase/migrations/20250722040743_fix_usage_tracking_schema.sql`)**
- `usage_tracking` table structure with `account_id`, `metric_type`, `quantity`, `period_start`, `period_end`
- `track_usage_event()` function for recording usage events
- `usage_metric_type` enum for different metric types
- Aggregation patterns for daily/monthly usage tracking

**AI Provider Integration Pattern (`apps/web/supabase/functions/process-invoice/index.ts`)**
- Existing Gemini API call structure with fetch to `generativelanguage.googleapis.com`
- Response parsing pattern for `geminiData.candidates[0].content.parts[0].text`
- Error handling for failed API calls
- Invoice processing workflow and status updates
- **Provider Abstraction**: Create provider registry/factory pattern similar to billing provider pattern (`packages/billing/gateway`) to support multiple AI providers
- Token extraction should be provider-agnostic: extract tokens from any provider's response format using provider-specific extractor
- **API Key Resolution**: Before making API call, check for account-specific API key in `ai_provider_api_keys` table, fall back to platform key from environment variables if not found
- **Key Usage Tracking**: Mark `uses_custom_api_key` in `ai_token_usage` table when account's own key is used vs platform key

**Customer Usage Dashboard (`apps/web/app/home/[account]/usage/_components/customer-usage-dashboard.tsx`)**
- Historical data fetching pattern with date range queries
- Chart rendering with recharts for usage trends
- Time range selector pattern (7d, 30d, current_billing, last_billing)
- Formatting utilities for numbers and currency

**Route Handler Pattern (`packages/next/src/routes/index.ts`)**
- `enhanceRouteHandler` function for creating authenticated API routes
- Schema validation with Zod
- Error handling and response formatting

**Settings Pages Pattern (`apps/web/app/home/[account]/settings/`)**
- Existing settings page structure with form handling and server actions
- Profile settings page pattern for form layout and validation
- Server actions for updating account settings using `enhanceAction` pattern
- Permission checks for team admin access to settings

## Out of Scope
- Retroactive tracking of token usage for invoices processed before implementation
- Real-time token usage streaming or WebSocket updates (use polling/refresh instead)
- Token usage optimization recommendations or AI suggestions
- Separate token usage billing page (integrate into existing billing/usage pages)
- Token usage alerts/notifications (use existing usage alert system)
- Token usage limits that block processing (only soft limits with overage charges)
- Token usage for other AI features beyond invoice extraction
- Token usage cost estimation or pricing calculator UI
- Token usage quotas or hard limits per account
- Token usage analytics beyond months/years breakdown (no predictive analytics)
- Provider-specific pricing models (all providers use same billing structure, provider is just metadata)
- Automatic provider switching based on cost or performance (provider selection is manual/configuration-based)
- OAuth-based API key management (use direct API key input only)
- API key sharing between accounts (each account has dedicated key if configured)
- API key usage quotas or rate limiting per key (handled by AI provider)
- Client/team admin ability to configure their own API keys (super admin only)
- Billing changes based on API key usage (Trizel always bills clients, separate keys are for cost optimization only)


