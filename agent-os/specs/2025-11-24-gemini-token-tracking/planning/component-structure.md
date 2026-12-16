# Component Structure: @kit/token-usage Package

## Package Overview

Create a reusable, provider-agnostic token usage tracking component package that can be used across the application:
- Account dashboards
- Admin panel (super admin access)
- Usage pages
- Invoice detail views

**Provider Support**: Components work with any AI provider (Gemini, Claude, OpenAI) and can display aggregated totals or provider-specific breakdowns.

## Package Structure

```
packages/token-usage/
├── src/
│   ├── components/
│   │   ├── token-usage-widget.tsx          # Main widget (like "My Campaigns")
│   │   ├── token-usage-card.tsx            # Individual metric card
│   │   ├── token-usage-chart.tsx           # Line chart component
│   │   ├── token-usage-details.tsx         # Detailed historical view
│   │   ├── token-usage-breakdown.tsx       # Breakdown by input/output
│   │   └── token-usage-table.tsx           # Per-invoice table view
│   ├── hooks/
│   │   ├── use-token-usage.ts              # Fetch current period usage
│   │   ├── use-token-usage-history.ts      # Fetch historical data (months/years)
│   │   └── use-token-usage-details.ts      # Fetch detailed per-invoice data
│   ├── lib/
│   │   ├── token-usage-api.ts              # API functions
│   │   ├── token-usage-utils.ts            # Formatting, calculations
│   │   └── token-usage-types.ts            # TypeScript types
│   └── index.ts                             # Package exports
├── package.json
└── tsconfig.json
```

## Component Specifications

### 1. TokenUsageWidget (Main Component)

**File**: `components/token-usage-widget.tsx`

**Props**:
```typescript
interface TokenUsageWidgetProps {
  accountId?: string;           // Optional: if not provided, uses current account
  showDetailsButton?: boolean;  // Show "View More" button (default: true)
  timeRange?: '24h' | 'week' | 'month';  // Default: 'month'
  compact?: boolean;            // Compact mode for smaller spaces
  adminView?: boolean;          // Super admin view (shows all accounts)
}
```

**Features**:
- Overview section with total tokens (aggregated across all providers)
- Line chart showing token usage over time (with optional provider breakdown)
- Time period selector (24h, Week, Month)
- Comparison to previous period (percentage change)
- Breakdown by input/output tokens (with optional provider filter)
- Provider breakdown toggle (show totals or filter by Gemini/Claude/OpenAI)
- "View More" / "Details" button → Opens detailed view

**Visual Layout** (Similar to "My Campaigns" widget):
```
┌─────────────────────────────────────────────┐
│ AI Token Usage                              │
│ [Account selector if adminView]             │
│ [Time Range: 24h | Week | Month ▼]         │
├─────────────────────────────────────────────┤
│ Overview                                     │
│ Total Tokens: 1,234,567                      │
│ +19.23% compared to last month              │
│                                             │
│ [Line Chart: Token Usage Over Time]         │
│ Mar 8 ──────────────────────── Apr 8        │
│                                             │
│ Breakdown:                                   │
│ • Input Tokens:  850,000 (68.8%)            │
│ • Output Tokens: 384,567 (31.2%)             │
│                                             │
│ By Provider:                                 │
│ • Gemini: 1,000,000 (81%)                   │
│ • Claude: 150,000 (12%)                      │
│ • OpenAI: 84,567 (7%)                        │
│ [Show All Providers ▼]                       │
│                                             │
│ [View More →]                                │
│ Last updated Today, 06:49 AM                │
└─────────────────────────────────────────────┘
```

### 2. TokenUsageDetails (Detailed Historical View)

**File**: `components/token-usage-details.tsx`

**Props**:
```typescript
interface TokenUsageDetailsProps {
  accountId?: string;
  adminView?: boolean;
  initialTimeRange?: 'month' | 'year' | 'all';
}
```

**Features**:
- **Historical data by months and years**
  - Monthly breakdown table (with provider column)
  - Yearly summary (with provider breakdown)
  - Year-over-year comparison (with provider trends)
- **Per-invoice breakdown**
  - Table showing each invoice with token usage and provider
  - Filterable and sortable (including provider filter)
  - Export to CSV/Excel (with provider filtering)
- **Trends and analytics**
  - Charts showing usage patterns (with provider series)
  - Peak usage periods (by provider)
  - Average tokens per invoice (by provider)
- **Provider filtering**
  - Filter by provider (Gemini/Claude/OpenAI/All)
  - Compare providers side-by-side
  - Provider-specific cost analysis
- **Export functionality**
  - Export historical data (with provider filtering)
  - Export per-invoice breakdown (with provider filtering)
  - Multiple formats (CSV, Excel, JSON)

**Visual Layout**:
```
┌─────────────────────────────────────────────┐
│ Token Usage Details                         │
│ [← Back]  [Export]  [Time Range: Month ▼]  │
├─────────────────────────────────────────────┤
│                                             │
│ Summary Cards                               │
│ [Total Tokens] [Avg per Invoice] [Peak]     │
│                                             │
│ Historical Chart (Months/Years)             │
│ [Line/Bar Chart showing trends]            │
│                                             │
│ Monthly Breakdown Table                    │
│ Month    | Provider | Input  | Output | Total | Cost   │
│ Jan 2025 | Gemini   | 850K   | 384K   | 1.2M  | $60   │
│ Jan 2025 | Claude   | 120K   | 45K    | 165K  | $8    │
│ Feb 2025 | Gemini   | 920K   | 410K   | 1.3M  | $65   │
│ ...                                         │
│ [Filter: All Providers ▼]                   │
│                                             │
│ Per-Invoice Breakdown                      │
│ [Table with filters and pagination]        │
│ Invoice | Provider | Date    | Input | Output | Total │
│ INV-001 | Gemini   | 11/24   | 12K   | 3.2K   | 15.2K │
│ INV-002 | Claude   | 11/24   | 8K    | 2.1K   | 10.1K │
│ ...                                         │
│                                             │
└─────────────────────────────────────────────┘
```

### 3. TokenUsageCard (Individual Metric Card)

**File**: `components/token-usage-card.tsx`

**Props**:
```typescript
interface TokenUsageCardProps {
  type: 'input' | 'output' | 'total';
  value: number;
  limit?: number;
  period: 'current' | 'previous';
  change?: number;  // Percentage change
}
```

**Features**:
- Display single metric (input/output/total)
- Progress bar if limit is set
- Percentage change indicator
- Color coding (Blue/Green/Purple)

### 4. TokenUsageChart (Line Chart)

**File**: `components/token-usage-chart.tsx`

**Props**:
```typescript
interface TokenUsageChartProps {
  data: TokenUsageDataPoint[];
  timeRange: '24h' | 'week' | 'month' | 'year';
  showBreakdown?: boolean;  // Show input/output separately
}
```

**Features**:
- Line chart using recharts (already in codebase)
- Multiple series (input, output, total)
- Tooltips with detailed information
- Responsive design

## Hooks

### useTokenUsage

**File**: `hooks/use-token-usage.ts`

```typescript
function useTokenUsage(accountId?: string, timeRange?: TimeRange) {
  // Returns:
  // - current usage data
  // - previous period comparison
  // - loading state
  // - error state
}
```

### useTokenUsageHistory

**File**: `hooks/use-token-usage-history.ts`

```typescript
function useTokenUsageHistory(
  accountId?: string,
  period: 'month' | 'year' | 'all'
) {
  // Returns:
  // - historical data by months/years
  // - aggregated statistics
  // - trends
}
```

### useTokenUsageDetails

**File**: `hooks/use-token-usage-details.ts`

```typescript
function useTokenUsageDetails(
  accountId?: string,
  filters?: {
    dateFrom?: Date;
    dateTo?: Date;
    invoiceId?: string;
  }
) {
  // Returns:
  // - per-invoice breakdown
  // - detailed records
  // - pagination info
}
```

## API Functions

### token-usage-api.ts

```typescript
// Fetch current period usage (with optional provider filter)
export async function getTokenUsage(
  accountId: string,
  timeRange: TimeRange,
  provider?: 'gemini' | 'claude' | 'openai' | 'all'
): Promise<TokenUsageSummary>

// Fetch historical data (with optional provider filter)
export async function getTokenUsageHistory(
  accountId: string,
  period: 'month' | 'year' | 'all',
  provider?: 'gemini' | 'claude' | 'openai' | 'all'
): Promise<TokenUsageHistory>

// Fetch detailed per-invoice data (with optional provider filter)
export async function getTokenUsageDetails(
  accountId: string,
  filters?: TokenUsageFilters & { provider?: 'gemini' | 'claude' | 'openai' | 'all' }
): Promise<TokenUsageDetails>

// Export data (with optional provider filter)
export async function exportTokenUsage(
  accountId: string,
  format: 'csv' | 'excel' | 'json',
  filters?: TokenUsageFilters & { provider?: 'gemini' | 'claude' | 'openai' | 'all' }
): Promise<Blob>
```

## Usage Examples

### In Account Dashboard

```tsx
import { TokenUsageWidget } from '@kit/token-usage';

<TokenUsageWidget 
  accountId={accountId}
  timeRange="month"
  showDetailsButton={true}
/>
```

### In Admin Panel (Super Admin)

```tsx
import { TokenUsageWidget } from '@kit/token-usage';

<TokenUsageWidget 
  accountId={selectedAccountId}  // Can select any account
  adminView={true}
  showDetailsButton={true}
/>
```

### In Usage Page

```tsx
import { TokenUsageDetails } from '@kit/token-usage';

<TokenUsageDetails 
  accountId={accountId}
  initialTimeRange="year"
/>
```

## Access Control

- **Account Owners/Admins**: Can view their own account's token usage
- **Super Admins**: Can view all accounts' token usage (via `adminView` prop)
- RLS policies ensure proper access control at database level

## Integration Points

1. **Dashboard**: Add widget to platform dashboard
2. **Admin Panel**: Add to admin usage/analytics pages
3. **Usage Page**: Add detailed view to account usage page
4. **Invoice Detail**: Show token usage for individual invoice

