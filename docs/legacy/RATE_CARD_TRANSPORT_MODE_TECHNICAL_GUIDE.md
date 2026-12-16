# Rate Card Transport Mode - Technical Implementation Guide

## Database Migration Plan

### Migration 1: Add Transport Mode to Rate Cards
```sql
-- Date: July 13, 2025
-- Add transport mode to rate cards and remove from lane pairs

-- Add transport_mode_id to rate_cards
ALTER TABLE public.rate_cards 
ADD COLUMN transport_mode_id UUID REFERENCES public.transport_modes(id);

-- Make it required for new rate cards (after data migration)
-- ALTER TABLE public.rate_cards ALTER COLUMN transport_mode_id SET NOT NULL;

-- Remove service_type_id from rate_card_lane_pairs (moved to container type level)
-- Keep for now, remove after migration
```

### Migration 2: Container Type Enhancements
```sql
-- Create weight break system for air freight
CREATE TABLE public.weight_breaks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    break_name VARCHAR(50) NOT NULL, -- e.g., '+45kg', '+100kg'
    weight_kg DECIMAL(10,2),
    display_order INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert standard weight breaks
INSERT INTO public.weight_breaks (break_name, weight_kg, display_order) VALUES
('MIN', 0, 1),
('+45kg', 45, 2),
('+100kg', 100, 3),
('+250kg', 250, 4),
('+500kg', 500, 5),
('+1000kg', 1000, 6);

-- Create transport mode to container type mapping
CREATE TABLE public.transport_mode_container_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transport_mode_id UUID REFERENCES public.transport_modes(id) NOT NULL,
    container_type VARCHAR(50) NOT NULL, -- 'FCL', 'LCL', 'FTL', 'LTL', 'WEIGHT_BASED'
    container_sizes UUID[] DEFAULT '{}', -- Array of container_size ids
    weight_breaks UUID[] DEFAULT '{}', -- Array of weight_break ids
    requires_size_selection BOOLEAN DEFAULT true,
    display_order INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(transport_mode_id, container_type)
);
```

### Migration 3: Spot Rate Support
```sql
-- Add spot rate fields to lane pairs
ALTER TABLE public.rate_card_lane_pairs 
ADD COLUMN lane_type VARCHAR(20) DEFAULT 'regular' CHECK (lane_type IN ('regular', 'spot')),
ADD COLUMN customer_account_id UUID REFERENCES public.accounts(id),
ADD COLUMN spot_reference VARCHAR(100),
ADD COLUMN spot_notes TEXT;

-- Create index for spot rate lookups
CREATE INDEX idx_lane_pairs_spot_lookup 
ON public.rate_card_lane_pairs(customer_account_id, lane_type, lane_valid_from, lane_valid_to)
WHERE lane_type = 'spot';
```

### Migration 4: Remove Rate Card Validity
```sql
-- First ensure all lane pairs have validity dates
UPDATE public.rate_card_lane_pairs lp
SET 
    lane_valid_from = COALESCE(lp.lane_valid_from, rc.valid_from, CURRENT_DATE),
    lane_valid_to = COALESCE(lp.lane_valid_to, rc.valid_to, CURRENT_DATE + INTERVAL '1 year')
FROM public.rate_cards rc
WHERE lp.rate_card_id = rc.id;

-- Then remove from rate cards
ALTER TABLE public.rate_cards 
DROP COLUMN IF EXISTS valid_from,
DROP COLUMN IF EXISTS valid_to;
```

### Migration 5: Enhanced Charge Codes
```sql
-- Add fields for better charge code management
ALTER TABLE public.charge_codes
ADD COLUMN is_standard BOOLEAN DEFAULT false,
ADD COLUMN applicable_modes UUID[] DEFAULT '{}', -- transport_mode_ids
ADD COLUMN charge_segment VARCHAR(20); -- 'ORIGIN', 'PORT_TO_PORT', 'DESTINATION'

-- Create account charge code settings
CREATE TABLE public.account_charge_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES public.accounts(id),
    charge_code_id UUID REFERENCES public.charge_codes(id),
    is_active BOOLEAN DEFAULT true,
    custom_name VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(account_id, charge_code_id)
);
```

## Sample Data Setup

### Transport Mode Container Mappings
```sql
-- Sea Freight Mappings
INSERT INTO public.transport_mode_container_mappings 
(transport_mode_id, container_type, container_sizes, requires_size_selection)
SELECT 
    tm.id, 
    'FCL',
    ARRAY(SELECT id FROM public.container_sizes WHERE size_code IN ('20GP', '40GP', '40HC', '45HC', '20RF', '40RF')),
    true
FROM public.transport_modes tm WHERE tm.transport_mode = 'sea';

INSERT INTO public.transport_mode_container_mappings 
(transport_mode_id, container_type, requires_size_selection)
SELECT tm.id, 'LCL', false
FROM public.transport_modes tm WHERE tm.transport_mode = 'sea';

-- Air Freight Mappings
INSERT INTO public.transport_mode_container_mappings 
(transport_mode_id, container_type, weight_breaks, requires_size_selection)
SELECT 
    tm.id, 
    'WEIGHT_BASED',
    ARRAY(SELECT id FROM public.weight_breaks ORDER BY display_order),
    false
FROM public.transport_modes tm WHERE tm.transport_mode = 'air';
```

## API Endpoints Updates

### 1. Rate Card Creation
```typescript
// POST /api/rate-cards
interface CreateRateCardRequest {
  transport_mode_id: string; // REQUIRED - Step 1
  rate_card_name: string;
  currency_id: string;
  // Remove: valid_from, valid_to
}
```

### 2. Container Options by Transport Mode
```typescript
// GET /api/transport-modes/:id/container-options
interface ContainerOptionsResponse {
  container_types: Array<{
    type: string; // 'FCL', 'LCL', 'WEIGHT_BASED'
    requires_size: boolean;
    sizes?: ContainerSize[];
    weight_breaks?: WeightBreak[];
  }>;
}
```

### 3. Spot Rate Creation
```typescript
// POST /api/rate-cards/:id/spot-rates
interface CreateSpotRateRequest {
  base_lane_pair_id: string; // Copy from this lane
  customer_account_id: string;
  spot_reference: string;
  lane_valid_from: string;
  lane_valid_to: string;
  charges: RateCardCharge[]; // Can override specific charges
}
```

## UI Component Changes

### 1. Rate Card Creation Wizard
```tsx
// Step 1: Transport Mode Selection (NEW)
<TransportModeSelector 
  onSelect={(modeId) => setTransportModeId(modeId)}
  required
/>

// Step 2: Basic Information
<RateCardBasicInfo 
  transportModeId={transportModeId} // Pass for context
  // Remove validity date fields
/>

// Step 3: Lane Pairs
<LanePairForm
  transportModeId={transportModeId} // Filter container options
  // Remove service_type field
/>
```

### 2. Container Type Selector Enhancement
```tsx
function ContainerTypeSelector({ transportModeId, value, onChange }) {
  const { data: options } = useContainerOptions(transportModeId);
  
  return (
    <Select value={value} onValueChange={onChange}>
      {options?.container_types.map(type => (
        <SelectItem key={type.type} value={type.type}>
          {type.label}
        </SelectItem>
      ))}
    </Select>
  );
}
```

### 3. Charge Code Fixes
```tsx
// Fix charge code persistence
function ChargeCodeSelector({ rateCardId, lanePairId, value, onChange }) {
  // Ensure value is properly bound
  const [selectedCodes, setSelectedCodes] = useState(value || []);
  
  useEffect(() => {
    // Load saved charge codes
    if (lanePairId) {
      loadSavedChargeCodes(lanePairId).then(codes => {
        setSelectedCodes(codes);
        onChange(codes);
      });
    }
  }, [lanePairId]);
  
  return (
    <MultiSelect
      value={selectedCodes}
      onChange={(codes) => {
        setSelectedCodes(codes);
        onChange(codes);
      }}
    />
  );
}
```

## Validation Engine Updates

### Spot Rate Priority
```sql
-- Update find_applicable_rate_card_lane function
CREATE OR REPLACE FUNCTION public.find_applicable_rate_card_lane_v2(
    p_invoice_id UUID
) RETURNS TABLE(...) AS $$
BEGIN
    -- First, try to find spot rates for the customer
    SELECT INTO v_lane_pair_id, v_rate_card_id
    FROM rate_card_lane_pairs lp
    JOIN rate_cards rc ON lp.rate_card_id = rc.id
    WHERE 
        lp.lane_type = 'spot'
        AND lp.customer_account_id = v_invoice.account_id
        AND lp.origin_location_id = v_invoice.origin_location_id
        AND lp.destination_location_id = v_invoice.destination_location_id
        AND v_invoice.invoice_date BETWEEN lp.lane_valid_from AND lp.lane_valid_to
    ORDER BY lp.created_at DESC
    LIMIT 1;
    
    -- If no spot rate, fall back to regular rates
    IF v_lane_pair_id IS NULL THEN
        -- Existing logic for regular rates
    END IF;
END;
$$ LANGUAGE plpgsql;
```

## Exchange Rate Integration

### Using exchangerate-api.com (Recommended)
```typescript
// services/exchange-rate.service.ts
export class ExchangeRateService {
  private readonly API_KEY = process.env.EXCHANGE_RATE_API_KEY;
  private readonly BASE_URL = 'https://v6.exchangerate-api.com/v6';
  private cache = new Map<string, { rate: number; timestamp: number }>();
  
  async getRate(from: string, to: string): Promise<number> {
    const cacheKey = `${from}_${to}`;
    const cached = this.cache.get(cacheKey);
    
    // Use cache if less than 24 hours old
    if (cached && Date.now() - cached.timestamp < 86400000) {
      return cached.rate;
    }
    
    const response = await fetch(
      `${this.BASE_URL}/${this.API_KEY}/pair/${from}/${to}`
    );
    const data = await response.json();
    
    this.cache.set(cacheKey, {
      rate: data.conversion_rate,
      timestamp: Date.now()
    });
    
    return data.conversion_rate;
  }
}
```

## Testing Checklist

### Phase 1 Testing
- [ ] Create rate card with transport mode selection
- [ ] Verify container options filter by transport mode
- [ ] Test charge code saving and loading
- [ ] Verify lane pair validity display

### Phase 2 Testing
- [ ] Create spot rate for existing lane pair
- [ ] Test invoice validation with spot rate priority
- [ ] Verify multi-carrier display in summary
- [ ] Test currency conversion display

### Phase 3 Testing
- [ ] Test exchange rate API integration
- [ ] Verify rate caching works correctly
- [ ] Test bulk charge code operations