# AI Token Usage Tracking - Spec Planning (Provider-Agnostic)

## 📋 Overview

This folder contains the planning documents for implementing AI token usage tracking for invoice extraction. The goal is to track input and output tokens used by AI providers (Gemini, Claude, OpenAI) per client/account to enable usage-based billing. **The system is designed to be provider-agnostic** to avoid rework when switching or adding AI providers.

## 📁 Files in This Folder

1. **raw-idea.md** - Initial problem statement and current state analysis (updated for provider-agnostic approach)
2. **research-questions.md** - Detailed clarifying questions that need answers
3. **answer-guide.md** - Guide to help answer the questions with templates and recommendations
4. **visual-mockup-integration.md** - How to integrate token usage into the dashboard UI
5. **decisions-summary.md** - All approved decisions (updated for provider-agnostic architecture)
6. **component-structure.md** - Component specifications (updated with provider breakdown features)
7. **provider-abstraction.md** - Provider abstraction architecture and design pattern
8. **byok-clarification.md** - Clarification on per-account API keys (super admin only, for cost optimization)
9. **README.md** (this file) - Overview and next steps

## 🎯 Current Status

✅ **Phase 1 Complete**: Spec folder initialized
✅ **Phase 2 Complete**: Requirements gathered and decisions documented
✅ **Decisions Summary**: See `decisions-summary.md` for all approved answers

## 📝 How to Answer the Questions

### Quick Start

1. **Read the questions**: Open `research-questions.md` to see all clarifying questions
2. **Use the guide**: Open `answer-guide.md` for templates and recommendations
3. **Review visual mockup**: See `visual-mockup-integration.md` for UI integration ideas
4. **Provide answers**: You can either:
   - Answer questions directly in conversation
   - Fill out the template in `answer-guide.md`
   - Answer questions one by one as we discuss

### Recommended Approach

If you're unsure about any answers, here's a **recommended comprehensive approach**:

```markdown
## Recommended Answers

### 1. Token Usage Granularity & Storage
- **1.1**: All of the above (per-invoice + daily + monthly aggregation)
- **1.2**: Both (separate metrics for detailed analysis, combined for billing)
- **1.3**: Hybrid (detailed table for per-invoice tracking + aggregated in usage_tracking)

### 2. Integration
- **2.1**: Add `gemini_input_tokens` and `gemini_output_tokens` to usage_metric_type enum
- **2.2**: Yes, include in billing calculations with separate pricing
- **2.3**: Yes, track for both process-invoice and process-incoming-emails

### 3. Data Capture
- **3.1**: Capture all three (promptTokenCount, candidatesTokenCount, totalTokenCount)
- **3.2**: Store invoice_id, model_name, account_id, timestamp, processing_status

### 4. Reporting
- **4.1**: All features (dashboard, trends, breakdown, alerts, export)
- **4.2**: Both (real-time updates + historical aggregations)

### 5. Billing
- **5.1**: Combination (base allocation + overage pricing)
- **5.2**: [Provide estimates if known, or we can estimate during implementation]
- **5.3**: Soft limits with overage charges

### 6. Technical
- **6.1**: In process-invoice Edge Function (extract from response, store immediately)
- **6.2**: Track tokens even if extraction fails (if API call succeeded)
- **6.3**: No, only track going forward

### 7. Security
- **7.1**: Account owners/admins + super admins
- **7.2**: Yes, include in audit logs for billing disputes
```

## 🎨 Visual Integration

Based on your dashboard mockup, token usage can be integrated in three ways:

1. **Usage Dashboard Cards** (Recommended)
   - Add token usage cards alongside existing metrics
   - Show input/output/total tokens with progress bars
   - Similar to existing usage metric cards

2. **Dedicated Widget**
   - Create a widget similar to "My Campaigns" from your mockup
   - Include line chart showing token usage over time
   - Time period selector and comparison to previous periods

3. **Invoice Detail View**
   - Show token usage per invoice in invoice detail page
   - Display in processing history section

See `visual-mockup-integration.md` for detailed designs and component structure.

## 🔄 Next Steps

### Immediate Actions

1. **Answer the Questions**: 
   - Review `research-questions.md`
   - Use `answer-guide.md` for guidance
   - Provide answers (can be done incrementally)

2. **Review Visual Integration**:
   - Check `visual-mockup-integration.md`
   - Confirm which integration approach you prefer
   - Provide any additional UI requirements

### After Questions Are Answered

1. **Generate Detailed Spec**: Run `/write-spec` command
2. **Create Database Schema**: Design tables and migrations
3. **Plan Implementation**: Break down into tasks
4. **Build Components**: Create UI components following the design

## 💡 Key Considerations

### Provider-Agnostic Design

**Critical Decision**: The system is designed to be **provider-agnostic** to avoid rework when switching AI providers.

**Benefits**:
- ✅ No rework when switching from Gemini to Claude/OpenAI
- ✅ Can track usage across multiple providers simultaneously
- ✅ Easy to add new providers (just add extractor class)
- ✅ Compare costs/usage across providers
- ✅ Follows existing provider abstraction patterns in codebase

**Architecture**:
- Provider enum: `gemini`, `claude`, `openai` (extensible)
- Token extractor interface with provider-specific implementations
- Database stores provider metadata for breakdown analysis
- UI components support provider filtering and comparison

See `provider-abstraction.md` for detailed architecture.

### Per-Account API Keys (Super Admin Only)

**Important Clarification**: Per-account API keys are **NOT** for clients to bring their own keys and pay providers directly.

**Purpose**:
- Enable usage isolation per client in provider dashboards
- Help Trizel optimize costs through better usage tracking
- Allow monitoring high-usage clients separately
- **Trizel still bills clients** for token usage regardless of which key is used

**Access**: Super admin only - team admins/clients cannot configure keys

See `byok-clarification.md` for detailed explanation.

### Other Considerations

- **Business Model**: How will you price token usage?
- **Customer Needs**: Do customers need detailed token visibility?
- **Operational Needs**: Do you need to monitor costs internally?
- **Scalability**: Expected invoice volume and growth?

## 📚 Related Documentation

- Existing usage tracking: `apps/web/app/home/[account]/billing/_components/usage-dashboard.tsx`
- Invoice processing: `apps/web/supabase/functions/process-invoice/index.ts`
- Usage tracking schema: `apps/web/supabase/migrations/20250722040743_fix_usage_tracking_schema.sql`

## ❓ Questions?

If you have questions about:
- **Technical feasibility**: We can discuss implementation options
- **UI/UX design**: We can refine the visual integration
- **Business requirements**: We can clarify billing models

Just ask! We can adjust the questions or provide more guidance as needed.

