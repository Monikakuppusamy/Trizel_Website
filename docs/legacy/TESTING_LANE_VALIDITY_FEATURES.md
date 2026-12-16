# Testing Lane Validity Features

## 🧪 How to Test the New Lane Validity UI

### 1. **Manual Testing Approach**

Since the vendor upload is having RLS policy issues, you can test the lane validity features using these approaches:

#### Option A: Test as a Shipper (Recommended)
1. Login as a shipper account
2. Go to Rate Cards page
3. Click "Add Rate Card" 
4. In Step 2 (Lane Pairs), you'll see the new lane validity date fields
5. Try selecting different dates and observe:
   - Calendar popup for easy date selection
   - Dates are constrained within rate card validity period
   - Visual timeline showing the selected period

#### Option B: Direct Database Insert
If you need to bypass RLS for testing, you can insert test data directly:

```sql
-- Insert a test rate card with lane validity
INSERT INTO public.rate_cards (
  account_id,
  rate_card_name,
  carrier_id,
  effective_from,
  effective_to,
  base_currency,
  is_active
) VALUES (
  'YOUR_ACCOUNT_ID',
  'Test Lane Validity Card',
  'CARRIER_ID',
  '2025-01-01',
  '2025-12-31',
  'USD',
  true
);

-- Insert lane pairs with specific validity periods
INSERT INTO public.rate_card_lane_pairs (
  rate_card_id,
  account_id,
  port_of_loading_code,
  port_of_discharge_code,
  service_scope,
  effective_from,
  effective_to,
  lane_valid_from,  -- New field
  lane_valid_to     -- New field
) VALUES (
  'RATE_CARD_ID',
  'YOUR_ACCOUNT_ID',
  'CNSHA',
  'AUMEL',
  'PORT_TO_PORT',
  '2025-01-01',
  '2025-12-31',
  '2025-01-01',     -- Lane specific start
  '2025-03-31'      -- Lane specific end
);
```

### 2. **Testing the Coverage Timeline**

1. Login as a shipper
2. Go to Rate Cards page
3. Click on "Lane Coverage Timeline" tab
4. You should see:
   - Visual timeline showing vendor coverage
   - Different colors for different vendors
   - Gaps in coverage highlighted
   - Time period selector (3/6/12 months)

### 3. **Test Scenarios**

#### Scenario 1: Overlapping Vendors
- Create two rate cards from different vendors
- Same route (CNSHA-AUMEL)
- Overlapping time periods
- Check timeline shows both vendors

#### Scenario 2: Sequential Coverage
- Vendor A: Jan-Mar 2025
- Vendor B: Apr-Jun 2025
- Check timeline shows smooth transition

#### Scenario 3: Coverage Gap
- Vendor A: Jan-Feb 2025
- Vendor B: Apr-May 2025
- Check timeline highlights March gap

### 4. **Quick SQL to Check Results**

```sql
-- View lane pairs with validity
SELECT 
  rc.rate_card_name,
  lp.port_of_loading_code,
  lp.port_of_discharge_code,
  lp.effective_from as rate_card_from,
  lp.effective_to as rate_card_to,
  lp.lane_valid_from,
  lp.lane_valid_to
FROM rate_card_lane_pairs lp
JOIN rate_cards rc ON lp.rate_card_id = rc.id
WHERE lp.lane_valid_from IS NOT NULL
ORDER BY lp.port_of_loading_code, lp.lane_valid_from;

-- Check coverage timeline
SELECT * FROM public.get_lane_coverage_timeline(
  'SHIPPER_ACCOUNT_ID',
  NULL, -- origin
  'CNSHA', -- POL
  'AUMEL', -- POD
  NULL, -- delivery
  '2025-01-01'::DATE,
  '2025-12-31'::DATE
);
```

## 🎯 Key Features to Verify

1. **Date Validation**
   - Lane dates cannot exceed rate card dates
   - Error messages are clear

2. **Visual Feedback**
   - Timeline updates when dates change
   - Calendar highlights valid date range

3. **Default Behavior**
   - If no lane dates specified, inherits rate card dates
   - Existing rate cards still work

4. **Coverage Timeline**
   - Shows all vendors for a route
   - Highlights gaps and overlaps
   - Responsive to filters

## 🐛 Known Issues

1. **Vendor Upload RLS**: The RLS policies for child tables need fixing
2. **TypeScript Warnings**: Some type definitions need updating
3. **Performance**: Large datasets may be slow on timeline

## 💡 Workarounds

If you can't get vendor upload working:
1. Create rate cards as shipper and assign to vendor
2. Use Supabase dashboard to insert test data
3. Temporarily disable RLS for testing (not recommended for production)

The core lane validity UI features are working and ready for testing!