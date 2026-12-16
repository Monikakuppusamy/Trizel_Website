# Rate Card Transport Mode Implementation Plan

## Overview
This document outlines the implementation plan for enhancing the rate card system with transport mode support, container type mappings, spot rates, and other improvements.

## 1. Transport Mode Integration

### Database Changes
- Add `transport_mode_id` to `rate_cards` table (references `transport_modes` table)
- Remove `service_type_id` from `rate_card_lane_pairs` table
- Transport modes: Air, Sea, Road, Rail, Multimodal

### UI Changes
- Add transport mode selection as Step 1 in rate card creation wizard
- All lane pairs inherit the selected transport mode
- Cannot mix transport modes within a single rate card

## 2. Container Type/Size Mapping by Transport Mode

### Proposed Mappings

#### Sea Freight
- **FCL (Full Container Load)**
  - 20GP (20ft General Purpose)
  - 40GP (40ft General Purpose)
  - 40HC (40ft High Cube)
  - 45HC (45ft High Cube)
  - 20RF (20ft Reefer)
  - 40RF (40ft Reefer)
- **LCL (Less than Container Load)**
  - No size selection (volume/weight based)

#### Air Freight
- **Weight Breaks** (instead of container sizes)
  - MIN (Minimum charge)
  - +45 kg
  - +100 kg
  - +250 kg
  - +500 kg
  - +1000 kg
- **Service Levels**
  - Standard
  - Express
  - Deferred

#### Road Freight
- **FTL (Full Truck Load)**
  - Box Truck (up to 26ft)
  - Straight Truck (26-33ft)
  - Semi-Trailer (48-53ft)
  - Flatbed
  - Refrigerated
- **LTL (Less than Truck Load)**
  - Pallet-based pricing
  - No size selection

#### Rail Freight
- **Container Types**
  - 20ft Container
  - 40ft Container
  - 53ft Container
  - Tank Car (liquids)
  - Hopper Car (bulk)
  - Boxcar
  - Flatcar

#### Multimodal
- Combination of above based on segments

### Database Structure
```sql
-- Create transport_mode_container_types mapping table
CREATE TABLE transport_mode_container_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transport_mode_id UUID REFERENCES transport_modes(id),
    container_type_id UUID REFERENCES container_types(id),
    container_sizes JSONB, -- Array of size_ids or weight breaks
    is_size_required BOOLEAN DEFAULT true,
    display_order INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

## 3. Charge Codes Fix

### Issues to Address
1. Charge codes not loading after save
2. Selected charge codes not showing in edit mode

### Solution
- Fix the charge code loading in rate card edit view
- Ensure proper data binding in the UI
- Add account-level charge code management
- Implement "apply to all LSP accounts" feature

## 4. Multiple Carriers per Route

### Current Design (Keep)
- Each carrier variation is a separate lane pair
- Example: CNTAO → AUMEL route
  - Lane Pair 1: Carrier SQ (Singapore Airlines)
  - Lane Pair 2: Carrier CX (Cathay Pacific)
  - Lane Pair 3: Carrier JD (JD Logistics)

### UI Enhancement
- Group lane pairs by route in the summary view
- Add carrier filter dropdown when multiple carriers exist for same route

## 5. Currency & Exchange Rates

### Supported Currencies
- USD, EUR, GBP, AUD, CNY, JPY, CAD, SGD, HKD, INR

### Exchange Rate API Options
1. **exchangerate-api.com** (Free tier: 1,500 requests/month)
2. **fixer.io** (Free tier: 100 requests/month)
3. **currencyapi.com** (Free tier: 300 requests/month)
4. **European Central Bank API** (Free, EUR base only)

### Implementation
- Store exchange rate used at time of conversion
- Display: "Converted using rate: 1 USD = 1.32 AUD (as of 2025-07-13)"
- Cache rates for 24 hours to minimize API calls

## 6. Spot Rate Implementation

### Database Changes
```sql
-- Add to rate_card_lane_pairs
ALTER TABLE rate_card_lane_pairs 
ADD COLUMN lane_type VARCHAR(20) DEFAULT 'regular' CHECK (lane_type IN ('regular', 'spot')),
ADD COLUMN customer_account_id UUID REFERENCES accounts(id),
ADD COLUMN spot_reference VARCHAR(100); -- Spot quote reference number
```

### Business Logic
- Spot rates have specific validity periods
- During invoice validation:
  1. Check for active spot rates first (within validity period)
  2. Fall back to regular rates if no spot rate found
- Spot rates are customer-specific

### UI Changes
- Add "Create Spot Rate" button in rate card details
- Show "SPOT" badge on spot rate lane pairs
- Filter to show/hide spot rates
- Display associated customer for spot rates

## 7. Validity Changes

### Remove Rate Card Validity
- Remove `valid_from` and `valid_to` from `rate_cards` table
- Remove validity display from rate card list

### Lane Pair Validity Display
- Show validity based on selected lane pair
- Format: "Valid from: 01-Apr-2025 | Valid to: 31-Mar-2026"
- If only one lane pair exists, show its validity prominently

## 8. Additional Improvements

### Remove Total from Summary
- Remove the sum of all charges (doesn't make business sense)
- Keep individual charge breakdowns

### Smart Validation
- Prevent selecting container sizes for Air freight
- Prevent selecting weight breaks for Sea FCL
- Show relevant options based on transport mode + container type

### UI Flow Improvements
1. **Step 1**: Select Transport Mode
2. **Step 2**: Basic Info (Name, Currency, Carrier)
3. **Step 3**: Add Lane Pairs
   - Container type options filtered by transport mode
   - Size/weight options based on container type
4. **Step 4**: Review & Submit

## Implementation Priority

### Phase 1 (Critical)
1. Add transport mode to rate card creation (Step 1)
2. Fix charge code loading issue
3. Implement container type/size filtering by transport mode
4. Remove rate card validity, use lane pair validity

### Phase 2 (Important)
5. Implement spot rates functionality
6. Add multiple carrier support in UI
7. Currency dropdown with basic conversion

### Phase 3 (Enhancement)
8. Exchange rate API integration
9. Advanced UI improvements
10. Bulk operations for charge codes

## Migration Approach
1. Add new columns without breaking existing functionality
2. Migrate existing data to new structure
3. Update UI to use new fields
4. Remove deprecated columns

## Testing Scenarios
1. Create rate cards for each transport mode
2. Verify container type/size filtering
3. Test spot rate validation priority
4. Verify charge code persistence
5. Test multi-carrier route selection
6. Validate currency conversion display