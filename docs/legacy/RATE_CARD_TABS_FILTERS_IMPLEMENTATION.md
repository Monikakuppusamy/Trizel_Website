# Rate Card Tabbed Interface with Filters Implementation

## Overview

We've successfully implemented a comprehensive tabbed interface for rate cards with advanced filtering capabilities. This feature separates active rate cards from historical ones and provides extensive filtering options.

## Features Implemented

### 1. Tabbed Interface
- **Active Rate Cards Tab**: Shows currently active, approved rate cards within their effective date range
- **Rate Card History Tab**: Shows expired, inactive, rejected, or superseded rate card versions
- Each tab displays a count badge showing the number of cards in that category

### 2. Comprehensive Filters

#### Quick Filters (Always Visible)
- **Search**: Full-text search across rate card names
- **LSP Filter**: For shipper accounts to filter by specific LSPs
- **Effective Period**: Date range picker for filtering by effective dates

#### Advanced Filters (Expandable)
- **Origin**: Filter by origin location
- **Port of Loading (POL)**: Filter by loading port
- **Port of Discharge (POD)**: Filter by discharge port
- **Destination**: Filter by destination location
- **Service Type**: Filter by service type (FCL, LCL, etc.)
- **Container Type**: Filter by container size/type
- **Carrier**: Filter by shipping carrier
- **Currency**: Filter by base currency

### 3. Filter Panel Features
- **Expandable Design**: Advanced filters are hidden by default to reduce clutter
- **Active Filter Count**: Badge shows number of active filters
- **Clear All**: Quick action to reset all filters
- **URL State Management**: Filters are preserved in URL parameters for bookmarking/sharing

## Technical Implementation

### Component Structure

```
rate-cards/
├── _components/
│   ├── rate-card-list-with-tabs.tsx        # Server component that fetches data
│   ├── rate-card-tabs-client.tsx           # Client component with tabs UI
│   └── rate-card-filters-panel.tsx         # Filter panel component
└── _lib/
    └── server/
        └── rate-card-vendor-actions.ts     # Updated query logic with filters
```

### Database Query Optimization

The implementation uses efficient database queries:
1. Lane pair filters are applied by first fetching matching rate card IDs
2. Results are then filtered in the main query
3. This approach avoids complex joins and maintains performance

### Active vs History Logic

**Active Rate Cards**:
- `is_active = true`
- `approval_status = 'approved'`
- Current date is within `effective_from` and `effective_to` range

**History Rate Cards**:
- Inactive cards (`is_active = false`)
- Rejected cards (`approval_status = 'rejected'`)
- Expired cards (current date > `effective_to`)
- Superseded versions of active cards

## Usage

### For Shippers
1. Navigate to Rate Cards page
2. Use the tabs to switch between active and historical rate cards
3. Apply filters to find specific rate cards
4. Filters persist when switching between tabs

### For LSPs
1. Same interface but with customer-specific filtering
2. Can filter by assigned customers
3. View both template and assigned rate cards

## Benefits

1. **Better Organization**: Clear separation between current and historical data
2. **Improved Performance**: Users see relevant data faster
3. **Enhanced Discovery**: Comprehensive filters help find specific rate cards quickly
4. **Historical Tracking**: Easy access to previous versions and expired cards
5. **User-Friendly**: Intuitive interface with visual indicators

## Future Enhancements

1. **Saved Filter Sets**: Allow users to save frequently used filter combinations
2. **Export Filtered Results**: Export filtered rate cards to Excel/CSV
3. **Filter Templates**: Pre-defined filter sets for common use cases
4. **Advanced Date Filters**: "Expiring Soon", "Recently Added", etc.
5. **Multi-Select Filters**: Select multiple values for each filter type