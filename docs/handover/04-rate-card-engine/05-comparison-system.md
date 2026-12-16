# Rate Card Comparison System

## What It Does

The comparison system allows shippers to compare rate cards across multiple vendors/LSPs for the same trade lanes. This helps shippers:

- Identify the cheapest option per lane
- Understand charge breakdowns by segment (origin, freight, destination, management)
- Negotiate better rates with data-backed insights
- Track pricing trends across vendors over time

## Key Files

| File | Purpose |
|------|---------|
| `_lib/server/rate-card-comparison.ts` | Core comparison logic |
| `_lib/server/rate-card-comparison-all-lanes.ts` | Extended comparison across all lanes |
| `_lib/server/rate-comparison-filters.ts` | Filter logic for comparison views |
| `_components/rate-comparison-view.tsx` | Main comparison UI |
| `_components/rate-comparison-dashboard.tsx` | Dashboard with summary stats |
| `_components/rate-comparison-results.tsx` | Results table/grid |
| `_components/rate-comparison-filters.tsx` | Filter controls |
| `_components/rate-comparison-button.tsx` | Trigger button for comparison |
| `_components/rate-card-list-with-comparison.tsx` | Rate card list with integrated comparison |

## Data Structures

### `ComparableRateCard`

Represents a single rate card in comparison format:

```typescript
interface ComparableRateCard {
  rate_card_id: string;
  rate_card_name: string;
  lsp_id: string;
  lsp_name: string;
  lsp_logo?: string;
  base_currency: string;
  effective_from: string;
  effective_to?: string;
  lane_pairs: Array<{
    origin_location_code: string;
    delivery_location_code: string;
    container_type_id?: string;
    container_size_id?: string;
    transport_mode_id?: string;
    service_type_id?: string;
    charges: Array<{
      charge_code_id: string;
      charge_code_name?: string;
      charge_amount: number;
      base_currency_amount?: number | null;
      currency_id: string;
    }>;
  }>;
}
```

### `LaneComparison`

The output of comparison -- one entry per unique lane, containing all rate cards that serve it:

```typescript
interface LaneComparison {
  origin_location_code: string;
  delivery_location_code: string;
  container_type_id?: string;
  container_size_id?: string;
  transport_mode_id?: string;
  service_type_id?: string;
  base_currency?: string;
  rate_cards: Array<{
    rate_card_id: string;
    rate_card_name: string;
    lsp_id: string;
    lsp_name: string;
    total_charge: number;
    currency: string;
    carrier_name?: string;
    container_type?: string;
    container_size?: string;
    transport_mode?: string;
    service_type?: string;
    charges_breakdown: Array<{
      charge_code_id: string;
      charge_code_name?: string;
      charge_amount: number;
      charge_currency?: string;
      charge_segment?: string;
      base_currency_amount?: number | null;
    }>;
  }>;
}
```

## Comparison Flow

```mermaid
flowchart TD
    A[Shipper requests comparison] --> B[getComparableRateCards]
    B --> C[Fetch assigned rate cards<br/>from rate_card_customer_assignments]
    C --> D[Fetch vendor-uploaded rate cards<br/>from rate_cards with vendor_relationship_id]
    D --> E[Combine unique rate card IDs]
    E --> F[Load rate cards with lane pairs and charges]
    F --> G[Group by lane key<br/>origin + destination + container + transport]
    G --> H[For each lane group:<br/>calculate totals per rate card]
    H --> I[Handle multi-currency<br/>via ExchangeRateService]
    I --> J[Return LaneComparison array]
    J --> K[UI highlights cheapest per lane]
```

### Step-by-Step

1. **Fetch assigned rate cards**: Query `rate_card_customer_assignments` for the shipper's account
2. **Fetch vendor-uploaded rate cards**: Query `rate_cards` where `account_id` matches and `vendor_relationship_id` is not null
3. **Combine**: Merge both sets, de-duplicate by rate card ID
4. **Load full data**: For each rate card, load lane pairs with their charges
5. **Group by lane**: Create a composite key from `origin_location_code + delivery_location_code + container_type_id + transport_mode_id + service_type_id`
6. **Calculate totals**: Sum all charges per rate card per lane, converting to base currency where needed
7. **Return**: Array of `LaneComparison` objects, one per unique lane

### Rate Card Eligibility

A rate card is included in comparison if:
- It is assigned to the shipper (via `rate_card_customer_assignments`) OR uploaded by a vendor for this account
- Its `approval_status` is one of: `submitted`, `pending_approval`, `approved`
- Its `is_active` is true

## Multi-Currency Handling

The `ExchangeRateService` (from `_lib/server/exchange-rate-service.ts`) converts charges to a common base currency for fair comparison.

When charges are in different currencies:
1. Use `exchange_rate_to_base` from the `rate_card_charges` record (if set during upload)
2. Fall back to account-level exchange rates from the `exchange_rates` table
3. All totals are displayed in the rate card's `base_currency`

The comparison UI shows both the original charge currency/amount and the converted base currency amount.

## Comparison UI

### Main View: `rate-comparison-view.tsx`

The comparison view displays a table/grid where:
- **Rows** represent unique trade lanes (origin -> destination)
- **Columns** represent rate cards from different vendors
- **Cells** show the total charge and a charges breakdown expandable panel
- The **cheapest option** per lane is visually highlighted

### Filters: `rate-comparison-filters.tsx`

Users can filter the comparison by:
- Origin location
- Destination location
- Carrier
- Container type/size
- Transport mode
- Date range (effective dates)

### Dashboard: `rate-comparison-dashboard.tsx`

Summary statistics:
- Number of comparable lanes across vendors
- Average price difference between cheapest and most expensive
- Potential savings if always choosing the cheapest option

## Filter Service

**File**: `_lib/server/rate-comparison-filters.ts`

Provides server-side filtering capabilities:
- Extracts unique origins, destinations, carriers from the comparison data
- Applies filter criteria before returning results
- Supports sorting by total charge (ascending/descending)

## All-Lanes Comparison

**File**: `_lib/server/rate-card-comparison-all-lanes.ts`

An extended variant that:
- Compares across ALL lanes, not just overlapping ones
- Shows lanes that only one vendor covers (useful for identifying gaps)
- Helps shippers understand which vendor has the broadest coverage

## Integration with Rate Card List

The `rate-card-list-with-comparison.tsx` component integrates comparison directly into the rate card listing:
- Users can select 2+ rate cards via checkboxes
- A "Compare Selected" button triggers the comparison view
- Results are displayed inline or in a modal

## Comparison for LSPs

LSPs can also use comparison to:
- Compare their own rates across different customers (if they manage multiple rate cards)
- Compare subcontractor rates (from partner rate cards)
- The `lsp-filter.tsx` component provides LSP-specific filtering

## Data Flow Diagram

```mermaid
graph LR
    subgraph Shipper Account
        A[Rate Card List]
        B[Comparison View]
    end
    
    subgraph Database
        C[rate_card_customer_assignments]
        D[rate_cards]
        E[rate_card_lane_pairs]
        F[rate_card_charges]
        G[rate_card_summaries]
    end
    
    subgraph LSP 1
        H[Rate Card A]
    end
    
    subgraph LSP 2
        I[Rate Card B]
    end
    
    H -->|assigned| C
    I -->|assigned| C
    A -->|select cards| B
    B -->|getComparableRateCards| C
    C --> D
    D --> E
    E --> F
    F -->|totals| G
    G -->|comparison data| B
```

## Performance Considerations

- Summaries (`rate_card_summaries`) are pre-calculated to avoid recomputing totals on every comparison
- The comparison fetches all data in parallel queries rather than sequentially
- Lane grouping uses in-memory maps for O(1) lookups
- Large comparisons (10+ rate cards, 100+ lanes) may benefit from pagination in the UI
