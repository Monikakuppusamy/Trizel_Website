# Rate Comparison Implementation Guide

## Overview

The rate comparison feature allows users to compare rates across multiple rate cards for the same lanes. It uses a two-step approach:

1. **Filter Page**: Users select filters to find lanes
2. **Dashboard Page**: Shows detailed comparison of selected lanes

## Current Implementation Issues

### 1. No Data Showing

The comparison feature requires:
- Rate cards must be **assigned** to the account via `rate_card_customer_assignments`
- Rate cards must be **active** (`is_active = true`)
- Rate cards must be **approved** (`approval_status = 'approved'`)
- Lanes must have **exact matches** across multiple rate cards

### 2. Strict Lane Matching

The current implementation creates a lane key using ALL attributes:
```typescript
const laneKey = [
  origin,
  destination,
  container_type_id || '',
  container_size_id || '',
  transport_mode_id || '',
  service_type_id || ''
].join('-');
```

This means two lanes are only considered "the same" if they match on:
- Origin/POL
- Destination/POD
- Container Type
- Container Size
- Transport Mode
- Service Type

## Recommended Improvements

### 1. Show Reference-Only Lanes

Currently, the UI filters out lanes with only one rate card. Instead, it should:

```typescript
// In RateComparisonResults component
const comparableLanes = lanes.filter(lane => lane.rateCards.length > 1);
const referenceOnlyLanes = lanes.filter(lane => lane.rateCards.length === 1);

// Show both sections in the UI
return (
  <>
    {comparableLanes.length > 0 && (
      <Section title="Comparable Lanes">
        {/* Show lanes with multiple rate cards */}
      </Section>
    )}
    
    {referenceOnlyLanes.length > 0 && (
      <Section title="Reference Only Lanes">
        <Alert>
          These lanes have only one rate card and cannot be compared.
          Consider requesting additional quotes for these routes.
        </Alert>
        {/* Show lanes with single rate cards */}
      </Section>
    )}
  </>
);
```

### 2. Flexible Lane Matching

Add comparison modes to allow less strict matching:

```typescript
// Add comparison mode selection
type ComparisonMode = 'exact' | 'route_only' | 'route_and_container';

// Create lane key based on mode
function createLaneKey(lane: any, mode: ComparisonMode): string {
  const origin = lane.origin_location_code || lane.port_of_loading_code || '';
  const destination = lane.delivery_location_code || lane.port_of_discharge_code || '';
  
  switch (mode) {
    case 'route_only':
      // Compare only origin and destination
      return `${origin}-${destination}`;
      
    case 'route_and_container':
      // Compare route + container type/size
      return [
        origin,
        destination,
        lane.container_type_id || '',
        lane.container_size_id || ''
      ].join('-');
      
    case 'exact':
    default:
      // Current behavior - all attributes must match
      return [
        origin,
        destination,
        lane.container_type_id || '',
        lane.container_size_id || '',
        lane.transport_mode_id || '',
        lane.service_type_id || ''
      ].join('-');
  }
}
```

### 3. Better Empty State Handling

When no comparable lanes are found:

```typescript
if (comparableLanes.length === 0) {
  return (
    <EmptyState>
      <h3>No Comparable Rates Found</h3>
      <p>We found {referenceOnlyLanes.length} lanes but they only have one rate card each.</p>
      
      <div className="mt-4">
        <h4>What you can do:</h4>
        <ul>
          <li>Request quotes from additional vendors for these routes</li>
          <li>Try adjusting your comparison mode to find more matches</li>
          <li>View individual rate cards for pricing reference</li>
        </ul>
      </div>
      
      {referenceOnlyLanes.length > 0 && (
        <Button onClick={() => setShowReferenceOnly(true)}>
          View Reference Rates ({referenceOnlyLanes.length})
        </Button>
      )}
    </EmptyState>
  );
}
```

## Debug Queries

Use the queries in `debug_rate_comparison_queries.sql` to:

1. Check if rate cards are properly assigned
2. Verify rate card status (active, approved)
3. Find lanes that could be compared
4. Identify why lanes might not be matching

## Implementation Priority

1. **High Priority**: Show reference-only lanes instead of hiding them
2. **Medium Priority**: Add comparison mode selector for flexible matching
3. **Low Priority**: Add inline comparison button back to rate cards list

## Testing Checklist

- [ ] Verify rate cards are assigned to the test account
- [ ] Confirm rate cards are active and approved
- [ ] Check that multiple rate cards have the same lanes
- [ ] Test with different comparison modes
- [ ] Verify reference-only lanes are displayed
- [ ] Test empty state messages are helpful