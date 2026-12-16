# Research Questions: Gemini AI Token Usage Tracking

## Phase 2: Requirements Research

Based on the initial analysis, here are the key questions that need to be answered to properly scope this feature:

### 1. Token Usage Granularity & Storage

**Question 1.1**: What level of granularity is needed for token tracking?
- [ ] Per-invoice tracking (individual record for each invoice processed)
- [ ] Daily aggregation (sum tokens per day per account)
- [ ] Monthly aggregation (sum tokens per month per account)
- [ ] All of the above (detailed per-invoice + aggregated views)

**Question 1.2**: Should we track tokens separately or as a combined metric?
- [ ] Separate metrics: `gemini_input_tokens` and `gemini_output_tokens`
- [ ] Combined metric: `gemini_total_tokens` (input + output)
- [ ] Both: separate for detailed analysis, combined for billing

**Question 1.3**: Where should token usage data be stored?
- [ ] Extend existing `usage_tracking` table with new metric types
- [ ] Create new `gemini_token_usage` table for detailed per-invoice tracking
- [ ] Hybrid: detailed table + aggregated in `usage_tracking`

### 2. Integration with Existing Systems

**Question 2.1**: How should this integrate with the existing usage tracking system?
- The system already has `usage_metric_type` enum with values like `invoices_processed`, `api_calls`, etc.
- Should we add `gemini_input_tokens` and `gemini_output_tokens` to this enum?
- Or create a separate tracking mechanism?

**Question 2.2**: Should token usage be included in billing calculations?
- [ ] Yes, include in monthly billing cycles and overage calculations
- [ ] No, track separately for reporting only
- [ ] Yes, but with separate pricing/rates from other metrics

**Question 2.3**: Do we need to track token usage for email-based invoice processing as well?
- Currently there's `process-incoming-emails` function that also uses Gemini
- Should we track tokens for both `process-invoice` and `process-incoming-emails`?

### 3. Data Capture & API Response

**Question 3.1**: How should we extract token usage from Gemini API responses?
- Gemini API response includes `usageMetadata` with:
  - `promptTokenCount` (input tokens)
  - `candidatesTokenCount` (output tokens)  
  - `totalTokenCount` (total)
- Should we capture all three values or just input/output?

**Question 3.2**: What metadata should be stored with token usage?
- Invoice ID (for per-invoice tracking)
- Model used (e.g., "gemini-2.5-flash")
- Processing timestamp
- Account ID
- Any other relevant context?

### 4. Reporting & Analytics

**Question 4.1**: What reporting features are needed for clients?
- [ ] Dashboard showing current month token usage
- [ ] Historical usage trends (charts/graphs)
- [ ] Per-invoice token breakdown
- [ ] Usage alerts when approaching limits
- [ ] Export functionality for usage reports

**Question 4.2**: Should clients see token usage in real-time or aggregated?
- [ ] Real-time: show tokens immediately after each invoice processing
- [ ] Aggregated: show daily/monthly summaries only
- [ ] Both: real-time updates + historical aggregations

### 5. Billing & Payment Plans

**Question 5.1**: How should token usage factor into payment plans?
- [ ] Separate token-based pricing tier (e.g., $X per 1000 tokens)
- [ ] Included in existing subscription tiers with token limits
- [ ] Overage charges when token usage exceeds plan limits
- [ ] Combination of base allocation + overage pricing

**Question 5.2**: What are the expected token usage patterns?
- Average tokens per invoice?
- Expected monthly token consumption per client?
- Peak usage scenarios to consider?

**Question 5.3**: Should there be token usage limits per plan?
- [ ] Yes, hard limits that block processing when exceeded
- [ ] Yes, soft limits with overage charges
- [ ] No limits, pure usage-based billing

### 6. Technical Implementation

**Question 6.1**: Where should token tracking be implemented?
- [ ] In `process-invoice` Edge Function (extract from response, store immediately)
- [ ] In `process-pending-invoices` Edge Function (batch processing)
- [ ] Separate tracking service/function
- [ ] Database trigger on invoice status changes

**Question 6.2**: How should we handle failed API calls or errors?
- [ ] Track tokens even if extraction fails (if API call succeeded)
- [ ] Only track tokens for successful extractions
- [ ] Track API errors separately for monitoring

**Question 6.3**: Should we track token usage retroactively for existing invoices?
- [ ] No, only track going forward
- [ ] Yes, if we can estimate or have historical data
- [ ] Yes, but mark as estimated vs. actual

### 7. Security & Access Control

**Question 7.1**: Who should have access to token usage data?
- [ ] Account owners/admins only
- [ ] All account members
- [ ] Super admins for all accounts
- [ ] Combination based on permissions

**Question 7.2**: Should token usage data be included in audit logs?
- [ ] Yes, for compliance and billing disputes
- [ ] No, keep separate from audit trail
- [ ] Yes, but with configurable retention

---

## Next Steps

Please provide answers to these questions so we can proceed with the detailed specification. If you have any visual mockups, diagrams, or additional context about billing requirements, please share those as well.

