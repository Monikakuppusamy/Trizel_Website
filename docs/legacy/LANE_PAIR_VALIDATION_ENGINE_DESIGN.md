# Lane Pair Validation Engine Design

## Overview
The lane pair validation engine is the core of TRIZEL's invoice validation system. It must handle complex scenarios where multiple LSPs can serve the same route with different validity periods, service levels, and pricing.

## Current State Analysis

### Existing Structure
- **rate_cards**: Has validity period (effective_from, effective_to)
- **rate_card_lane_pairs**: Links lanes to rate cards but NO individual validity
- **Key Fields**:
  - service_scope (DOOR_TO_DOOR, PORT_TO_PORT, etc.)
  - carrier_id, service_type_id, transport_mode_id
  - container_type_id, container_size_id
  - Location codes (origin, POL, POD, delivery)

### Current Limitations
1. Lane pairs inherit validity from parent rate card only
2. Cannot have overlapping LSPs for same route with different periods
3. No unique constraint on lane characteristics

## Proposed Design

### 1. Enhanced Lane Pair Structure

```sql
-- Add to rate_card_lane_pairs table
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN lane_valid_from DATE;
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN lane_valid_to DATE;
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN priority INTEGER DEFAULT 100;
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN is_exclusive BOOLEAN DEFAULT false;

-- Add vendor reference for faster lookups
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN vendor_id UUID REFERENCES public.accounts(id);

-- Add supplier information
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN supplier_name VARCHAR(255);
ALTER TABLE public.rate_card_lane_pairs ADD COLUMN supplier_code VARCHAR(50);
```

### 2. Unique Lane Characteristics

A "unique lane" is defined by the combination of:
- **Route**: origin → POL → POD → delivery (based on service_scope)
- **Carrier**: carrier_id (shipping line/airline)
- **Service Type**: service_type_id (FCL, LCL, Express, Standard)
- **Transport Mode**: transport_mode_id (Sea, Air, Road)
- **Container Specs**: container_type_id + container_size_id
- **Supplier**: supplier_code (if applicable)

### 3. Validation Rules

#### Rule 1: No Exact Duplicates
Two LSPs cannot offer identical service:
```sql
-- Unique constraint on lane characteristics
CREATE UNIQUE INDEX idx_unique_lane_service ON public.rate_card_lane_pairs (
    COALESCE(origin_location_code, ''),
    port_of_loading_code,
    port_of_discharge_code,
    COALESCE(delivery_location_code, ''),
    carrier_id,
    service_type_id,
    transport_mode_id,
    COALESCE(container_type_id, '00000000-0000-0000-0000-000000000000'),
    COALESCE(container_size_id, '00000000-0000-0000-0000-000000000000'),
    COALESCE(supplier_code, ''),
    vendor_id
) WHERE is_active = true 
  AND (lane_valid_to IS NULL OR lane_valid_to >= CURRENT_DATE);
```

#### Rule 2: Validity Period Management
- Lane validity must be within rate card validity
- Overlapping periods allowed ONLY if service differs
- Exclusive lanes block all overlaps

#### Rule 3: Priority-Based Selection
When multiple valid options exist:
1. Check exclusivity flag
2. Use priority field (lower number = higher priority)
3. Most specific match wins (more fields populated)
4. Price comparison as tiebreaker

### 4. Edge Cases & Solutions

#### Case 1: Same Route, Different Carriers
**Scenario**: CEVA uses Maersk, GEODIS uses MSC for CNSHA-AUMEL
**Solution**: Different carrier_id makes them unique lanes
**Validation**: Both can be active simultaneously

#### Case 2: Same Route, Different Service Levels
**Scenario**: CEVA offers FCL, GEODIS offers LCL for same route
**Solution**: Different service_type_id makes them unique
**Validation**: Customer chooses based on shipment type

#### Case 3: Seasonal Contracts
**Scenario**: 
- CEVA: Jan-June 2025 for CNSHA-AUMEL
- GEODIS: July-Dec 2025 for CNSHA-AUMEL
**Solution**: Non-overlapping lane_valid_from/to periods
**Validation**: System picks based on invoice date

#### Case 4: Overlapping with Different Prices
**Scenario**: Both offer same service but different prices
**Solution**: 
- Must have differentiator (carrier, service type, supplier)
- If truly identical, use exclusive flag or priority

#### Case 5: Partial Route Coverage
**Scenario**: 
- LSP1: DOOR_TO_DOOR service
- LSP2: PORT_TO_PORT service only
**Solution**: Different service_scope makes them unique
**Validation**: Match based on shipment requirements

### 5. Invoice Validation Logic

```sql
-- Function to find applicable rate for invoice
CREATE OR REPLACE FUNCTION find_applicable_rate_card_lane(
    p_shipper_account_id UUID,
    p_invoice_date DATE,
    p_origin_code VARCHAR,
    p_pol_code VARCHAR,
    p_pod_code VARCHAR,
    p_delivery_code VARCHAR,
    p_carrier_id UUID,
    p_service_type_id UUID,
    p_transport_mode_id UUID,
    p_container_type_id UUID,
    p_container_size_id UUID,
    p_supplier_code VARCHAR
) RETURNS UUID AS $$
DECLARE
    v_lane_pair_id UUID;
BEGIN
    -- Find matching lane pair with priority
    SELECT id INTO v_lane_pair_id
    FROM rate_card_lane_pairs lp
    WHERE 
        -- Route matching based on service scope
        (
            (service_scope = 'PORT_TO_PORT' AND 
             port_of_loading_code = p_pol_code AND 
             port_of_discharge_code = p_pod_code)
            OR
            (service_scope = 'DOOR_TO_DOOR' AND 
             origin_location_code = p_origin_code AND
             port_of_loading_code = p_pol_code AND 
             port_of_discharge_code = p_pod_code AND
             delivery_location_code = p_delivery_code)
            -- Add other service scope combinations
        )
        -- Service characteristics
        AND (carrier_id = p_carrier_id OR carrier_id IS NULL)
        AND (service_type_id = p_service_type_id OR service_type_id IS NULL)
        AND (transport_mode_id = p_transport_mode_id)
        AND (container_type_id = p_container_type_id OR container_type_id IS NULL)
        AND (container_size_id = p_container_size_id OR container_size_id IS NULL)
        AND (supplier_code = p_supplier_code OR supplier_code IS NULL)
        -- Validity checks
        AND is_active = true
        AND p_invoice_date BETWEEN COALESCE(lane_valid_from, effective_from) 
                              AND COALESCE(lane_valid_to, effective_to, '9999-12-31'::DATE)
        -- Shipper must have relationship with vendor
        AND EXISTS (
            SELECT 1 FROM vendor_relationships vr
            WHERE vr.shipper_account_id = p_shipper_account_id
            AND vr.vendor_account_id = lp.vendor_id
            AND vr.status = 'active'
        )
    ORDER BY
        is_exclusive DESC,  -- Exclusive lanes first
        priority ASC,       -- Lower priority number = higher priority
        -- Specificity score (more non-null fields = more specific)
        (CASE WHEN carrier_id IS NOT NULL THEN 1 ELSE 0 END +
         CASE WHEN service_type_id IS NOT NULL THEN 1 ELSE 0 END +
         CASE WHEN container_type_id IS NOT NULL THEN 1 ELSE 0 END +
         CASE WHEN container_size_id IS NOT NULL THEN 1 ELSE 0 END +
         CASE WHEN supplier_code IS NOT NULL THEN 1 ELSE 0 END) DESC
    LIMIT 1;
    
    RETURN v_lane_pair_id;
END;
$$ LANGUAGE plpgsql;
```

### 6. Conflict Detection

```sql
-- Function to detect conflicts when adding new lane
CREATE OR REPLACE FUNCTION check_lane_conflicts(
    p_new_lane RECORD
) RETURNS TABLE (
    conflicting_lane_id UUID,
    vendor_name VARCHAR,
    conflict_type VARCHAR,
    severity VARCHAR
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        lp.id,
        a.name,
        CASE 
            WHEN lp.is_exclusive THEN 'EXCLUSIVE_BLOCK'
            WHEN /* exact match logic */ THEN 'EXACT_DUPLICATE'
            WHEN /* overlap logic */ THEN 'PERIOD_OVERLAP'
            ELSE 'PRIORITY_CONFLICT'
        END,
        CASE
            WHEN lp.is_exclusive THEN 'HIGH'
            WHEN /* exact match */ THEN 'HIGH'
            ELSE 'MEDIUM'
        END
    FROM rate_card_lane_pairs lp
    JOIN accounts a ON a.id = lp.vendor_id
    WHERE /* conflict detection logic */;
END;
$$ LANGUAGE plpgsql;
```

### 7. UI/UX Considerations

#### Lane Pair Creation
- Validity period selector with rate card bounds
- Conflict warnings in real-time
- Visual timeline showing coverage
- Suggestion of gaps in coverage

#### Conflict Resolution UI
- Side-by-side comparison of conflicting lanes
- Options: Override, Adjust Dates, Change Priority
- Impact analysis (affected invoices)

#### Coverage Dashboard
- Timeline view by route
- Gap analysis
- Overlap warnings
- Cost comparison across vendors

### 8. Migration Strategy

1. **Phase 1**: Add new columns with defaults
   - lane_valid_from = effective_from
   - lane_valid_to = effective_to
   - priority = 100
   - is_exclusive = false

2. **Phase 2**: Update validation functions
   - Maintain backward compatibility
   - Add feature flag for new logic

3. **Phase 3**: UI updates
   - New fields in forms
   - Timeline visualizations
   - Conflict warnings

4. **Phase 4**: Enable strict validation
   - Activate unique constraints
   - Enable conflict detection

### 9. Performance Considerations

1. **Indexes**:
   ```sql
   CREATE INDEX idx_lane_validity ON rate_card_lane_pairs(lane_valid_from, lane_valid_to);
   CREATE INDEX idx_lane_vendor ON rate_card_lane_pairs(vendor_id);
   CREATE INDEX idx_lane_route ON rate_card_lane_pairs(
       port_of_loading_code, 
       port_of_discharge_code,
       service_scope
   );
   ```

2. **Materialized Views** for common queries
3. **Partitioning** by date range for large datasets

### 10. Testing Scenarios

1. **Basic Coverage**: Single LSP, continuous periods
2. **Handover**: CEVA Jan-Jun, GEODIS Jul-Dec
3. **Competition**: Multiple LSPs, different services
4. **Exclusivity**: One LSP blocks others
5. **Gaps**: Periods with no coverage
6. **Complex Routes**: Multi-modal, transshipment

## Implementation Checklist

- [ ] Database schema updates
- [ ] Validation functions
- [ ] Conflict detection logic
- [ ] API endpoints for lane management
- [ ] UI components for validity periods
- [ ] Timeline visualization
- [ ] Migration scripts
- [ ] Test cases
- [ ] Performance testing
- [ ] Documentation

## Success Metrics

1. **Accuracy**: 100% correct vendor selection
2. **Performance**: <100ms validation time
3. **Flexibility**: Support all business scenarios
4. **Usability**: <5 min to set up new lane
5. **Reliability**: Zero incorrect invoices