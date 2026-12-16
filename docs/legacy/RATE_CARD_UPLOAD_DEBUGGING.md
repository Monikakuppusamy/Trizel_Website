# Rate Card Upload Debugging Documentation

## Issue Overview
**Date**: August 14, 2025  
**Problem**: DPWorld CSV rate card upload shows correct data in preview but incorrect/missing data after upload to database

## Symptoms

### Preview Stage (Working)
- Shows correct number of rate cards (1 instead of 2)
- Displays all lane pairs with transit times
- Shows valid date ranges
- Displays charges with proper names

### After Upload (Not Working)
1. **Charge Codes**: All showing as "Unknown Charge" with `charge_code_id = NULL`
2. **Foreign Keys**: All reference IDs are NULL:
   - `carrier_id = NULL`
   - `container_type_id = NULL`
   - `container_size_id = NULL`
   - `incoterms_id = NULL`
   - `transport_mode_id = NULL`
3. **Currency**: Shows default USD instead of actual currencies from CSV
4. **Missing Data**: Various fields not being captured properly

## CSV Structure (DPWorld Format)

```
Row 1: Charge codes (1024, 1027, 2003, etc.)
Row 2: Headers including charge names
Row 3+: Data rows
```

Example:
```csv
| ... | 1024 | 1027 | 2003 | ...
| ... | Container Haulage | Documentation Fee | Container Service Charge | ...
| ... | 500 | 125 | 1725 | ...
```

## Database Schema

### Key Tables
- `rate_cards`: Main rate card information
- `rate_card_lane_pairs`: Lane pair details with foreign keys
- `rate_card_charges`: Charge details with `charge_code_id` reference
- `charge_codes`: Master charge code definitions (id, charge_code, charge_name)
- `carriers`: Carrier definitions
- `container_types`: Container type enum (fcl, lcl, air_cargo, etc.)
- `container_sizes`: Container sizes (20GP, 40HC, etc.)
- `inco_terms`: Incoterm definitions
- `transport_modes`: Transport mode definitions

### Important Column Discoveries
- `container_sizes` table uses `size_code` column, NOT `container_size`
- `container_types` is an enum with values: fcl, lcl, air_cargo, break_bulk, ro_ro
- `rate_card_charges` does NOT have a `charge_name` column

## Issues Identified and Fixes Attempted

### 1. Charge Code Mapping Issue

**Problem**: Charge codes not being linked to `charge_codes` table

**Root Cause**: 
- CSV has vendor charge codes (1024, 2003, etc.)
- These need to be looked up in `charge_codes` table by numeric value
- The UUID from `charge_codes.id` should be stored as `charge_code_id`

**Fix Attempted**:
```typescript
// Look up charge code by numeric value
const { data: existingChargeCode } = await supabase
  .from('charge_codes')
  .select('id, charge_name, charge_display_name')
  .eq('charge_code', chargeCodeNum)
  .maybeSingle();

if (existingChargeCode) {
  chargeCodeId = existingChargeCode.id; // Store UUID
  chargeName = existingChargeCode.charge_display_name || existingChargeCode.charge_name;
}
```

**Additional Issue Found**: 
- Insert was trying to add non-existent `charge_name` field to `rate_card_charges`
- Fixed by removing this field and using `charge_description` instead

### 2. Container Type/Size Mapping

**Problem**: Container types and sizes not being resolved

**CSV Values**: "40HC DRY", "20GP REEFER", etc.

**Database Values**:
- Container Types: fcl, lcl, air_cargo, break_bulk, ro_ro
- Container Sizes: 20GP, 20RF, 40HC, 40RF, 45HC, etc.

**Fix Attempted**:
```typescript
// Parse "40HC DRY" -> type: "fcl", size: "40HC"
function getContainerTypeAndSizeIds(containerValue: string) {
  // Map DRY/REEFER -> fcl
  // Map LCL -> lcl
  // Parse size codes: 40HC, 20GP, etc.
}
```

### 3. Carrier ID Resolution

**Problem**: Carriers not being looked up/created properly

**CSV Format**: "CMDU/YMLU" (multiple carriers separated by /)

**Fix Attempted**:
```typescript
// Split carriers and create separate lane pairs
const carrierNames = lanePair.shippingLine.split('/').map(c => c.trim());
for (const carrierName of carrierNames) {
  const carrierId = await getOrCreateCarrier(supabase, carrierName);
  // Create lane pair with carrierId
}
```

### 4. Incoterm and Transport Mode

**Problem**: Not being resolved to database IDs

**Fix Attempted**:
```typescript
// Look up incoterm by code
const { data: existingIncoterm } = await supabase
  .from('inco_terms')
  .select('id')
  .eq('incoterm_code', trimmedCode)
  .maybeSingle();

// Map shipment mode to transport mode
// FCL/LCL -> sea, AIR -> air, etc.
```

### 5. Client-Server Context Issue

**Major Discovery**: The CSV is parsed twice:
1. **Client-side** for preview (works correctly)
2. **Server-side** for actual upload (loses context)

**Problem**: Global variable `chargeCodeNames` populated on client but empty on server

**Fix Attempted**:
```typescript
// Embed charge names in row data during parsing
if (chargeNameMappings[chargeCode]) {
  row[`_chargeName_${chargeCode}`] = chargeNameMappings[chargeCode];
}

// Retrieve from row data during grouping
const chargeNameFromRow = row[`_chargeName_${header}`];
const chargeName = chargeNameFromRow || chargeCodeNames[header] || `Charge ${header}`;
```

## ROOT CAUSE DISCOVERED

### The Issue: Two Different Upload Paths

The upload logic has **TWO COMPLETELY DIFFERENT CODE PATHS**:

1. **Vendor/Shipper Upload Path** (`uploadRateCardAction`):
   - Uses `createRateCardsInDatabase` function
   - Has all the helper functions for lookups
   - Properly sets foreign keys
   - This path was fixed but NOT being used

2. **LSP Upload Path** (`uploadLSPRateCardAction`):
   - Uses `createLSPRateCards` function
   - **DOES NOT use any helper functions**
   - **Hardcodes all foreign keys to NULL**
   - **Hardcodes charge_code_id to NULL**
   - This is the path being used for DPWorld uploads

### Why This Happened

The account type determines which path is used:
```javascript
if (accountType === 'lsp') {
  // Uses uploadLSPRateCardAction -> createLSPRateCards (BROKEN)
} else {
  // Uses uploadRateCardAction -> createRateCardsInDatabase (FIXED)
}
```

### Evidence

From `lsp-rate-card-actions.ts`:
```typescript
// Line 199 - Hardcoded to NULL
charge_code_id: null, // Can be linked later if needed

// Lines 156-181 - No foreign key lookups
.insert({
  // No carrier_id
  // No container_type_id
  // No container_size_id
  // No incoterms_id
  // No transport_mode_id
})
```

## Current Status

The fixes were applied to the WRONG upload path. The LSP upload path needs to be updated to:
1. Import and use the helper functions from rate-card-upload.ts
2. Look up and set all foreign key references
3. Properly map charge codes

## Debugging Queries Used

```sql
-- Check uploaded rate card lane pairs
SELECT 
  rclp.id,
  rclp.carrier_id,
  rclp.container_type_id,
  rclp.container_size_id,
  rclp.incoterms_id,
  rclp.transport_mode_id
FROM rate_card_lane_pairs rclp
WHERE rclp.rate_card_id IN (
  SELECT id FROM rate_cards 
  WHERE rate_card_name LIKE '%DPWorld%' 
  ORDER BY created_at DESC 
  LIMIT 1
);

-- Check uploaded charges
SELECT 
  rcc.charge_code_id,
  rcc.charge_description,
  rcc.charge_currency,
  rcc.charge_amount,
  cc.charge_code,
  cc.charge_name
FROM rate_card_charges rcc
LEFT JOIN charge_codes cc ON cc.id = rcc.charge_code_id
WHERE rcc.lane_pair_id IN (
  SELECT id FROM rate_card_lane_pairs 
  WHERE rate_card_id IN (
    SELECT id FROM rate_cards 
    WHERE rate_card_name LIKE '%DPWorld%' 
    ORDER BY created_at DESC 
    LIMIT 1
  )
);
```

## Files Modified

1. `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
   - Main file handling CSV parsing and database insertion
   - Functions: parseCSVContent, groupRateCardData, createRateCardsInDatabase
   - Helper functions for reference lookups

2. `/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx`
   - Component handling file upload and preview
   - Calls server action on confirm

3. `/apps/web/app/home/[account]/rate-cards/_lib/server/server-actions.ts`
   - Server action that re-parses CSV and calls database functions

## Key Functions Flow

```
1. Client: User uploads CSV
2. Client: parseCSVContent() -> parses CSV, stores charge names
3. Client: groupRateCardData() -> groups into rate cards
4. Client: Shows preview (works correctly)
5. User clicks "Confirm & Upload"
6. Server: uploadRateCardAction() called
7. Server: parseCSVContent() -> re-parses CSV (loses charge names)
8. Server: groupRateCardData() -> groups data (missing context)
9. Server: createRateCardsInDatabase() -> inserts into DB
   - Creates rate_cards record
   - For each lane pair:
     - Looks up/creates carrier
     - Looks up/creates incoterm
     - Looks up transport mode
     - Looks up container type/size
     - Creates rate_card_lane_pairs record
     - For each charge:
       - Looks up charge code
       - Creates rate_card_charges record
```

## Hypothesis for Root Cause

The issue appears to be in the `createRateCardsInDatabase` function where:
1. Reference lookups are failing silently (returning NULL)
2. Error handling might be swallowing important errors
3. The lookups might be using wrong column names or values

## Next Steps to Debug

1. **Add extensive logging** in createRateCardsInDatabase to see:
   - Exact values being looked up
   - Query results (including errors)
   - What's being inserted

2. **Test individual lookup functions** with known values:
   - Test getOrCreateCarrier with "CMDU"
   - Test getContainerTypeAndSizeIds with "40HC DRY"
   - Test getOrCreateIncoterm with "CIF"

3. **Check if the parsed data structure** is different between client and server:
   - Log the full lanePair object
   - Compare client vs server parsed output

4. **Verify database permissions** for creating new records in reference tables

5. **Consider alternative approach**:
   - Store the fully resolved IDs in the preview data
   - Pass resolved IDs to server instead of re-parsing

## Lessons Learned

1. Global variables don't persist across client-server boundaries
2. Database column names matter (size_code vs container_size)
3. Enum values need exact matches (fcl not FCL or DRY)
4. Silent failures in lookups can cause NULL foreign keys
5. Complex CSV parsing should maintain context throughout the flow