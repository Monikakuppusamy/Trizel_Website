# Debugging Vendor Name Display Issue

## Steps to Debug:

1. **Check Browser Console**
   - Open the rate card detail page where vendor name should appear
   - Open browser console (F12)
   - Look for the console.log outputs we added:
     ```
     Rate card vendor info: {...}
     Vendor display debug: {...}
     ```

2. **Check Network Tab**
   - In browser DevTools, go to Network tab
   - Refresh the page
   - Look for the request that fetches rate card data
   - Check the response to see if `vendor_name` is included

3. **Add Temporary Debug Code**
   Add this to the rate card detail page right after line 314 to see what's being rendered:

   ```typescript
   {console.log('Rendering vendor info - vendor_name:', rate_card.vendor_name)}
   {console.log('Rendering vendor info - full rate_card:', rate_card)}
   ```

4. **Check Component Props**
   The vendor name should be displayed based on this hierarchy:
   - First: `rate_card.vendor_name` (from the vendor_name column)
   - Second: `rate_card.vendor_account?.name` (from joined vendor account)
   - Third: `rate_card.vendor_relationship?.vendor_name` (from vendor relationship)
   - Fallback: "Rate Card Provider"

5. **Verify Data Flow**
   - Check if `getRateCardById` is returning vendor_name
   - Check if the data is being passed correctly to the component
   - Check if the TypeScript interface includes vendor_name

## Common Issues:

1. **Migration Not Applied**
   ```sql
   -- Check if migration was applied
   SELECT * FROM supabase_migrations 
   WHERE name LIKE '%vendor_name%'
   ORDER BY executed_at DESC;
   ```

2. **TypeScript Type Issue**
   - The RateCard interface might not include vendor_name
   - Check `/apps/web/app/home/[account]/rate-cards/_lib/types.ts`

3. **Data Not Being Fetched**
   - The select query might not include vendor_name
   - Check the actual SQL being generated

4. **RLS Blocking Access**
   - Even though vendor_name is on the rate_cards table, RLS might block it
   - Test with a direct query as the user

## Quick Fix Test:

1. Manually set vendor_name for one rate card:
   ```sql
   UPDATE rate_cards 
   SET vendor_name = 'TEST VENDOR NAME'
   WHERE id = 'your-rate-card-id';
   ```

2. Check if "TEST VENDOR NAME" appears in the UI

3. If it doesn't appear, the issue is in the frontend code
4. If it does appear, the issue is in the data population

## Frontend Quick Check:

In the rate card detail page, temporarily replace line 314-318 with:
```typescript
<div className="text-xl font-bold">
  VENDOR NAME: {rate_card.vendor_name || 'NOT SET'}
</div>
```

This will clearly show if the vendor_name field is reaching the frontend.