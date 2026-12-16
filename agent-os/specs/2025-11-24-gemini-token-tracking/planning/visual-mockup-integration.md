# Visual Mockup Integration: Token Usage Dashboard

## Overview

Based on the provided dashboard mockup, here's how Gemini AI token usage tracking can be integrated into the existing dashboard structure.

## Integration Options

### Option 1: Add to Existing Usage Dashboard (Recommended)

**Location**: `/apps/web/app/home/[account]/billing/_components/usage-dashboard.tsx`

**Implementation**: Add token usage cards alongside existing metrics (invoices_processed, storage_gb, etc.)

**Visual Design**:
- Similar card style to existing usage metrics
- Show input tokens, output tokens, and total tokens
- Progress bars showing usage vs limits
- Color coding: Blue for input, Green for output, Purple for total

**Example Card Layout**:
```
┌─────────────────────────────────┐
│ AI Token Usage          [Icon]  │
├─────────────────────────────────┤
│ 1,234,567                       │
│ / 2,000,000 tokens              │
│                                 │
│ [Progress Bar: 61.7%]           │
│ 61.7% used                      │
│                                 │
│ Input:  850,000 tokens          │
│ Output: 384,567 tokens          │
└─────────────────────────────────┘
```

### Option 2: Dedicated Token Usage Widget (✅ APPROVED)

**Location**: Reusable component in `@kit/token-usage` package
- Can be used in main dashboard (`/apps/web/app/home/[account]/_components/platform-dashboard.tsx`)
- Can be used in admin panel for super admin access
- Can be used in account usage pages

**Visual Design**: Similar to "My Campaigns" widget from mockup:
- Title: "AI Token Usage"
- Overview section with total tokens
- Line chart showing token usage over time (like the campaign performance graph)
- Time period selector (24h, Week, Month)
- Comparison to previous period
- Breakdown by input/output tokens
- **"View More" or "Details" button** → Navigate to comprehensive historical view

**Details View Requirements**:
- Comprehensive historical data by months and years
- Per-invoice breakdown
- Trends and analytics
- Export functionality

**Widget Structure**:
```
┌─────────────────────────────────────────────┐
│ AI Token Usage                              │
│ 3 persons and @admin have access             │
│ [Current Month ▼]                            │
├─────────────────────────────────────────────┤
│ Overview                                     │
│ Total Tokens: 1,234,567                      │
│ +19.23% compared to last month              │
│                                             │
│ [Line Chart: Token Usage Over Time]         │
│ Mar 8 ──────────────────────── Apr 8      │
│                                             │
│ Breakdown:                                   │
│ • Input Tokens:  850,000 (68.8%)            │
│ • Output Tokens: 384,567 (31.2%)            │
│                                             │
│ Last updated Today, 06:49 AM                │
└─────────────────────────────────────────────┘
```

### Option 3: Invoice Detail Integration

**Location**: `/apps/web/app/home/[account]/invoices/[id]/_components/`

**Visual Design**: Add token usage information to invoice processing details:
- Show tokens used for each invoice extraction
- Display in invoice processing history
- Include cost estimate if applicable

**Example Display**:
```
Processing Information
├─ Status: Processed
├─ Processed At: 2025-11-24 10:30 AM
├─ AI Extraction:
│  ├─ Input Tokens: 12,450
│  ├─ Output Tokens: 3,280
│  ├─ Total Tokens: 15,730
│  └─ Estimated Cost: $0.08
└─ Model: gemini-2.5-flash
```

## Component Structure

### New Components to Create

1. **TokenUsageCard** (`_components/token-usage-card.tsx`)
   - Displays token usage for a single metric (input/output/total)
   - Shows progress bar and limits
   - Similar to existing usage metric cards

2. **TokenUsageWidget** (`_components/token-usage-widget.tsx`)
   - Comprehensive widget with chart and breakdown
   - Similar to "My Campaigns" widget style
   - Includes time period selector

3. **TokenUsageChart** (`_components/token-usage-chart.tsx`)
   - Line chart showing token usage trends
   - Uses recharts (already in codebase)
   - Similar to campaign performance chart

4. **InvoiceTokenUsage** (`invoices/[id]/_components/invoice-token-usage.tsx`)
   - Shows token usage for individual invoice
   - Displays in invoice detail view

## Integration with Existing Dashboard

### Current Dashboard Structure

The platform dashboard (`platform-dashboard.tsx`) uses:
- Card components from `@kit/ui/card`
- Grid layout with responsive columns
- Charts from `recharts`
- Icons from `lucide-react`

### Adding Token Usage

**Step 1**: Add to usage metrics enum
```typescript
const METRIC_CONFIG = {
  // ... existing metrics
  gemini_input_tokens: {
    label: 'AI Input Tokens',
    icon: Zap,
    unit: 'tokens',
    color: 'text-blue-600',
  },
  gemini_output_tokens: {
    label: 'AI Output Tokens',
    icon: Sparkles,
    unit: 'tokens',
    color: 'text-green-600',
  },
  gemini_total_tokens: {
    label: 'Total AI Tokens',
    icon: Brain,
    unit: 'tokens',
    color: 'text-purple-600',
  },
};
```

**Step 2**: Add widget to dashboard grid
```tsx
<div className="lg:col-span-6">
  <TokenUsageWidget accountId={accountId} />
</div>
```

**Step 3**: Add cards to usage dashboard
```tsx
// In usage-dashboard.tsx
{usage.map((metric) => {
  // ... existing logic
  // Token metrics will automatically appear
})}
```

## Visual Design Guidelines

### Colors (Based on Mockup)
- **Primary**: Dark background with light text
- **Accent**: Blue for input tokens, Green for output tokens
- **Progress Bars**: Use existing Progress component styling
- **Charts**: Match existing chart color scheme

### Typography
- **Headings**: Match existing card titles
- **Numbers**: Large, bold for main metrics
- **Labels**: Small, muted for secondary info

### Spacing
- **Card Padding**: Match existing usage cards
- **Grid Gaps**: Use existing gap-4 or gap-6
- **Chart Height**: 200-300px for line charts

## Responsive Design

- **Mobile**: Single column, stacked cards
- **Tablet**: 2 columns for metric cards
- **Desktop**: 4 columns for metric cards, full width for widgets

## Data Flow

```
Gemini API Response
  ↓
Extract usageMetadata
  ↓
Store in database (usage_tracking or gemini_token_usage)
  ↓
Aggregate for billing period
  ↓
Display in dashboard components
```

## Example Implementation

See the existing `usage-dashboard.tsx` for reference:
- Uses `useQuery` for data fetching
- Fetches from `/api/billing/usage/${accountId}`
- Displays metrics in grid layout
- Shows progress bars and limits
- Handles loading and error states

## Next Steps

1. Answer clarifying questions (see `answer-guide.md`)
2. Create database schema for token tracking
3. Implement API endpoints for token usage data
4. Build UI components following this design
5. Integrate into existing dashboard structure

