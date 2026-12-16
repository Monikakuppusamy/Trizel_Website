# Rate Validation Testing Guide

## Quick Start - Setting Up Test Data

### Option 1: Using Supabase Studio (Recommended for Local)

1. Open Supabase Studio: http://localhost:54323
2. Go to SQL Editor
3. Copy and paste the contents of `/apps/web/supabase/seed-rate-validation-test-data.sql`
4. Run the SQL

This will create:
- Rate cards for Maersk carrier
- Lane pairs for Shanghai-LA and Singapore-Rotterdam routes
- Charges with some intentional discrepancies
- Matching rules for flexible charge matching

### Option 2: Manual Data Entry

1. Create a Rate Card:
   - Go to Rate Cards section
   - Create new rate card for your carrier
   - Set validity dates that cover your invoice dates

2. Add Lane Pairs:
   - Add lane pairs matching your invoice routes
   - For PORT_TO_PORT, only fill POL and POD fields

3. Add Charges:
   - Add charges matching your invoice line items
   - Use similar charge codes or descriptions

4. Configure Matching Rules (optional):
   - Go to validation settings
   - Add description-based matching rules

## Understanding "No Matches Found"

When validation shows 0 matches, it's usually because:

### 1. **No Rate Cards Exist**
- Check if you have rate cards for the invoice's carrier
- Verify rate card is active and within validity dates

### 2. **Route Mismatch**
- Invoice line items need origin/destination data
- Lane pairs must match these routes
- Service scope must align (PORT_TO_PORT, DOOR_TO_DOOR, etc.)

### 3. **Missing Charge Codes**
- Line items should have charge codes
- Or create matching rules based on descriptions

### 4. **Date Mismatch**
- Invoice date must fall within rate card validity period

## Testing Scenarios

### Scenario 1: Perfect Match
```sql
-- Create rate with exact matching amounts
INSERT INTO rate_card_charges (charge_amount) VALUES (1250.00);
-- Invoice has same amount: $1250.00
-- Result: Matched, no discrepancy
```

### Scenario 2: Overcharge Detection
```sql
-- Rate card has lower amount
INSERT INTO rate_card_charges (charge_amount) VALUES (1200.00);
-- Invoice has higher amount: $1250.00
-- Result: Discrepancy - Overcharge $50
```

### Scenario 3: Unmatched Items
```sql
-- No rate card for specific charge
-- Result: Unmatched status
```

## CSV Import for Testing (Future Enhancement)

For production, you would:
1. Import rate cards via CSV/Excel
2. Map columns to database fields
3. Validate and save

For now, use SQL scripts or manual entry for testing.

## Debugging Tips

### Check Your Data

```sql
-- Check if rate cards exist
SELECT * FROM rate_cards WHERE account_id = 'your-account-id';

-- Check lane pairs
SELECT * FROM rate_card_lane_pairs WHERE rate_card_id IN (
  SELECT id FROM rate_cards WHERE account_id = 'your-account-id'
);

-- Check charges
SELECT * FROM rate_card_charges WHERE lane_pair_id IN (
  SELECT id FROM rate_card_lane_pairs WHERE account_id = 'your-account-id'
);

-- Check invoice line items have location data
SELECT id, description, origin_location, destination_location, charge_code_id 
FROM invoice_line_items 
WHERE invoice_id = 'your-invoice-id';
```

### Enable Debug Logging

In the browser console, check:
- Network tab for API calls
- Response data for validation results

### Common Issues and Fixes

1. **"No rate cards found"**
   - Create rate cards for the carrier
   - Check account_id matches

2. **"0 matched items"**
   - Add location data to invoice line items
   - Create matching lane pairs
   - Add charge codes or matching rules

3. **Wrong calculations**
   - Check UOM (units of measurement)
   - Verify quantity calculations
   - Check currency conversions

## Production Best Practices

1. **Rate Card Management**
   - Version rate cards by date
   - Keep historical rates for audit
   - Use effective dates properly

2. **Matching Rules**
   - Start with charge code matching (most accurate)
   - Add description patterns for flexibility
   - Test rules thoroughly

3. **Validation Workflow**
   - Auto-validate on invoice upload
   - Review all discrepancies
   - Track resolution history

## Next Steps

1. **For Testing**: Use the SQL script to create test data
2. **For Production**: 
   - Build rate card import UI
   - Create rate card templates
   - Implement bulk operations

## Support

If validation still shows no matches after following this guide:
1. Check the logs in terminal
2. Verify data in Supabase Studio
3. Review the validation logic in `rate-validation.service.ts`