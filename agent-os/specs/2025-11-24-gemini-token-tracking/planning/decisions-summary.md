# Decisions Summary: AI Token Usage Tracking (Provider-Agnostic)

## ✅ Approved Approach

### 1. Token Usage Granularity & Storage

**1.1 Granularity**: ✅ **All of the above**
- Per-invoice tracking (individual record for each invoice processed)
- Daily aggregation (sum tokens per day per account)
- Monthly aggregation (sum tokens per month per account)

**1.2 Separate vs Combined**: ✅ **Both**
- Separate metrics: `ai_input_tokens` and `ai_output_tokens` for detailed analysis (provider-agnostic)
- Combined metric: `ai_total_tokens` for billing (aggregated across all providers)
- Provider field stored in detailed table for breakdown analysis

**1.3 Storage**: ✅ **Hybrid**
- Detailed table (`ai_token_usage`) for per-invoice tracking with `provider` field (enum: gemini, claude, openai)
- Aggregated in `usage_tracking` table for billing and reporting (can aggregate across providers or filter by provider)

### 2. Integration with Existing Systems

**2.1 Integration**: ✅ **Extend existing system with provider abstraction**
- Add `ai_input_tokens`, `ai_output_tokens`, and `ai_total_tokens` to `usage_metric_type` enum (provider-agnostic)
- Create `ai_provider` enum type with values: gemini, claude, openai (extensible for future providers)
- Provider abstraction layer similar to billing provider pattern (`packages/billing/gateway`)

**2.2 Billing**: ✅ **Yes, include in billing**
- Include in monthly billing cycles and overage calculations (aggregated across all providers)
- Separate pricing/rates from other metrics
- Support provider-specific pricing if needed in future (currently all providers use same billing structure)

**2.3 Email Processing**: ✅ **Yes**
- Track tokens for both `process-invoice` and `process-incoming-emails` functions
- Support any configured AI provider (not just Gemini)

### 3. Data Capture & API Response

**3.1 Extraction**: ✅ **Provider-agnostic extraction with provider-specific implementations**
- Create `TokenExtractor` interface with provider-specific implementations:
  - `GeminiTokenExtractor`: Extract from `usageMetadata.promptTokenCount`, `candidatesTokenCount`, `totalTokenCount`
  - `ClaudeTokenExtractor`: Extract from Claude API response (structure TBD when implemented)
  - `OpenAITokenExtractor`: Extract from OpenAI API response (structure TBD when implemented)
- Provider selection via config table or per-account settings

**3.2 Metadata**: ✅ **Store comprehensive metadata including provider**
- Invoice ID (for per-invoice tracking)
- Provider (gemini, claude, openai)
- Model used (e.g., "gemini-2.5-flash", "claude-3-opus", "gpt-4")
- Processing timestamp
- Account ID
- Processing status (success/failed)
- Source (direct_upload/email)

### 4. Reporting & Analytics

**4.1 Features**: ✅ **All features**
- Dashboard showing current month token usage
- Historical usage trends (charts/graphs)
- Per-invoice token breakdown
- Usage alerts when approaching limits
- Export functionality for usage reports

**4.2 Real-time vs Aggregated**: ✅ **Both**
- Real-time: show tokens immediately after each invoice processing
- Aggregated: show daily/monthly summaries

### 5. Billing & Payment Plans

**5.1 Pricing Model**: ✅ **Combination**
- Base allocation included in subscription tiers
- Overage charges when token usage exceeds plan limits

**5.2 Usage Patterns**: ⏳ **To be determined during implementation**

**5.3 Limits**: ✅ **Soft limits with overage charges**
- Allow usage beyond limits
- Charge overage rates for excess usage

### 6. Technical Implementation

**6.1 Implementation Location**: ✅ **In process-invoice Edge Function with provider abstraction**
- Create provider registry/factory pattern (similar to billing provider pattern)
- Extract token usage from API response using appropriate provider-specific extractor
- Store immediately after API call with provider metadata
- Also implement in `process-incoming-emails` function
- Provider can be configured globally or per-account via config table

**6.2 Error Handling**: ✅ **Track tokens even if extraction fails**
- Track tokens if API call succeeded (even if JSON parsing failed)
- Track API errors separately for monitoring
- Provider-specific error handling if needed

**6.3 Retroactive Tracking**: ✅ **No**
- Only track going forward from implementation date

**6.4 Provider Extensibility**: ✅ **Easy to add new providers**
- To add new provider (e.g., Claude): Add to `ai_provider` enum, create extractor class, register in factory
- No changes needed to database schema, UI components, or billing logic
- Follows existing provider pattern from billing system

### 7. Security & Access Control

**7.1 Access**: ✅ **Account owners/admins + super admins**
- Account owners and admins can view their account's token usage
- Super admins can view all accounts' token usage

**7.2 Audit Logs**: ✅ **Yes**
- Include in audit logs for compliance and billing disputes

### 8. API Key Management (Per-Account Keys - Super Admin Only)

**8.1 Purpose**: ✅ **Usage isolation and cost optimization**
- Super admin can register separate API keys with providers for high-usage clients
- Enables monitoring usage per client in provider dashboards
- Helps Trizel reduce platform costs through better usage tracking and organization
- **NOT** for clients to pay providers directly

**8.2 Access Control**: ✅ **Super admin only**
- Only super admins can configure API keys for client accounts
- Team admins/clients cannot add or override API keys
- Prevents clients from bypassing Trizel billing

**8.3 Billing**: ✅ **Trizel always bills clients**
- Trizel tracks and bills clients for token usage regardless of which API key is used
- Separate API keys are for Trizel's cost optimization, not for changing client billing
- Client billing remains the same - Trizel charges clients for usage

**8.4 Storage**: ✅ **Encrypted with pgsodium**
- Store API keys encrypted using pgsodium (similar to LSP banking details)
- Never expose keys in API responses
- Show only masked keys (last 4 characters) in UI

## 🎨 UI/UX Requirements

### Widget Design

**Component Location**: ✅ **Reusable component in `@kit/token-usage`**
- Create as a shared package component in `packages/token-usage/`
- Can be used in multiple places (dashboard, admin panel, etc.)
- See `component-structure.md` for detailed specifications

**Widget Style**: ✅ **Dedicated "AI Token Usage" widget (provider-agnostic)**
- Similar style to "My Campaigns" widget from mockup
- Overview section showing total tokens (aggregated across all providers)
- Line chart showing token usage over time (with optional provider breakdown)
- Breakdown by input/output tokens (with optional provider filter)
- Comparison to previous periods
- Time period selector (24h, Week, Month)
- Provider breakdown toggle (show totals or breakdown by Gemini/Claude/OpenAI)
- **"View More" or "Details" button** → Opens comprehensive historical view

**Details View**: ✅ **Comprehensive historical data with provider breakdown**
- "View More" or "Details" button in widget navigates to detailed view
- Detailed view shows:
  - **Historical data by months and years** (primary requirement)
  - Provider breakdown (filter by Gemini/Claude/OpenAI or view all)
  - Per-invoice breakdown table with provider column
  - Trends and analytics charts (with provider series)
  - Export functionality (CSV, Excel, JSON) with provider filtering
  - Filters and pagination for large datasets (including provider filter)

**Access Control**: ✅ **Available for super admin**
- Super admin can view token usage for all accounts
- Account owners/admins can view their own account's usage
- Component supports `adminView` prop for super admin access

## 📦 Component Structure

### Package: `@kit/token-usage`

```
packages/token-usage/
├── src/
│   ├── components/
│   │   ├── token-usage-widget.tsx          # Main widget component
│   │   ├── token-usage-card.tsx            # Individual metric card
│   │   ├── token-usage-chart.tsx           # Line chart component
│   │   ├── token-usage-details.tsx         # Detailed view component
│   │   └── token-usage-breakdown.tsx       # Breakdown by input/output
│   ├── hooks/
│   │   ├── use-token-usage.ts              # Fetch token usage data
│   │   └── use-token-usage-history.ts      # Fetch historical data
│   ├── lib/
│   │   ├── token-usage-api.ts              # API functions
│   │   └── token-usage-utils.ts             # Utility functions
│   └── index.ts                             # Package exports
├── package.json
└── tsconfig.json
```

## 🔄 Next Steps

1. ✅ **Spec Shaping Complete** - All decisions documented
2. ⏭️ **Generate Detailed Spec** - Run `/write-spec` command
3. 📊 **Design Database Schema** - Create tables and migrations
4. 🎨 **Build Components** - Create reusable `@kit/token-usage` package
5. 🔌 **Implement API** - Create endpoints for token usage data
6. 📱 **Integrate UI** - Add widgets to dashboard and admin panel

