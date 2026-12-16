# Lane Pair Billing Model

## Overview

In the Trizel platform, lane pairs are billed based on unique routes, not by the number of carriers serving those routes. This document explains how lane pair billing works and the implementation details.

## Key Concepts

### What is a Lane Pair?

A lane pair represents a shipping route defined by four key locations:
- **Origin Location**: Where the cargo originates
- **Port of Loading (POL)**: Where cargo is loaded onto the vessel
- **Port of Discharge (POD)**: Where cargo is unloaded from the vessel
- **Destination Location**: Final delivery location

### Billing Principle

**One Route = One Billable Lane Pair**, regardless of how many carriers serve that route.

Example:
- Route: Shanghai → Los Angeles → Chicago
- Carriers: Maersk, MSC, CMA CGM
- Storage: 3 database entries (one per carrier)
- **Billing: 1 lane pair** ✓

## Implementation Details

### Database Structure

The current database structure maintains carrier-level granularity:

```sql
rate_card_lane_pairs (
  id,
  rate_card_id,
  origin_location_code,
  port_of_loading_code,
  port_of_discharge_code,
  delivery_location_code,
  carrier_id,
  -- other fields
)
```

### Billing Calculation

We calculate billable lane pairs by counting unique routes:

```typescript
// TypeScript implementation
const uniqueRoutes = new Set(
  lanePairs.map(lp => 
    `${lp.origin || 'ANY'}-${lp.pol || 'ANY'}-${lp.pod || 'ANY'}-${lp.destination || 'ANY'}`
  )
);
const billableLanePairs = uniqueRoutes.size;
```

### Database Views and Functions

1. **billable_lane_pairs_summary**: Provides a summary of billable vs configured lane pairs per rate card
2. **get_billable_lane_pairs_breakdown()**: Returns detailed breakdown showing carriers per route
3. **get_account_billable_lane_pairs()**: Calculates total billable lane pairs at account level

## User Interface

### Real-time Billing Information

The rate card creation/edit form displays:
- **Total Configured Entries**: Actual database rows (carrier-route combinations)
- **Billable Lane Pairs**: Unique routes for billing purposes
- **Route Breakdown**: Shows which carriers serve each billable route

### Visual Example

```
Total Configured Entries: 5
Billable Lane Pairs: 2

Route Breakdown:
1. Shanghai → LA → Chicago
   Carriers: Maersk, MSC, CMA CGM

2. Singapore → NY → Boston
   Carriers: Hapag-Lloyd, ONE
```

## Benefits

1. **Fair Pricing**: Customers pay per unique route, not per carrier option
2. **Flexibility**: Can offer multiple carrier options without increasing customer costs
3. **Operational Clarity**: Maintains carrier-level detail for operations while simplifying billing
4. **Transparency**: Clear visualization of what customers are being charged for

## Multi-Carrier Selection Workflow

When creating/editing rate cards:

1. User defines a route (Origin → POL → POD → Destination)
2. User selects multiple carriers for that route
3. System creates one database entry per carrier
4. Billing counts this as one lane pair

## Future Considerations

If needed, we could:
1. Add a `lane_pair_group_id` field to explicitly group carriers
2. Create a separate billing_lane_pairs table
3. Implement tiered pricing based on carrier count

Currently, the view-based approach provides the best balance of simplicity and functionality.