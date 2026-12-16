# Fixes - December 2025: Rate Cards, Charge Code Mappings & UI Improvements

## Summary

This document covers fixes implemented on December 2, 2025 related to:
1. Rate card form sticky navigation and validation error panel overlap
2. Rate card versioning SQL function fixes (search_path issues)
3. Clearing `needs_review` flag after successful rate card save
4. Charge code mapping CSRF and authentication issues
5. UI improvements for modal dialogs and select components
6. Tax display enhancements in charge templates

---

## 1. Rate Card Form - Sticky Navigation Bar Fix

### Problem
The validation error panel was overlapping the Next/Submit buttons at the bottom of the rate card form, causing users to accidentally click the wrong button.

### Solution
1. Changed navigation buttons from fixed full-width positioning to sticky positioning within the content area
2. Moved validation error summary panel from `bottom-4` to `bottom-20` to avoid overlap with sticky nav

### Files Modified

**`apps/web/app/home/[account]/rate-cards/_components/rate-card-creation-form.tsx`**
```tsx
{/* Sticky Navigation Bar at Bottom - within content area */}
<div className="sticky bottom-0 z-40 -mx-4 mt-6 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:-mx-6 sm:px-6">
  <div className="flex items-center justify-between gap-4">
    {/* Cancel, Step indicator, Back/Next/Submit buttons */}
  </div>
</div>
```

**`apps/web/app/home/[account]/rate-cards/_components/validation-error-summary.tsx`**
```tsx
// Changed from bottom-4 to bottom-20 to avoid overlap with sticky nav
return (
  <div className="fixed bottom-20 right-4 z-50 max-w-md">
```

---

## 2. Rate Card Versioning - SQL Function Fixes

### Problem
Rate card versioning functions were failing with errors related to:
- `search_path` not being set correctly
- Column name mismatches
- Trigger functions missing `public.` schema prefixes

### Solution
Created migration to fix SQL functions with proper `SET search_path = ''` and explicit `public.` schema prefixes for all table/function references.

### Files Modified

**`apps/web/supabase/migrations/20251202084246_fix_submit_rate_card_approval_search_path.sql`**
- Fixed `create_rate_card_version` function
- Fixed trigger functions with proper schema prefixes
- Ensured all functions use `SET search_path = ''` for security

---

## 3. Rate Card - Clear `needs_review` Flag on Save

### Problem
When a rate card was edited and saved after being flagged for review, the `needs_review` flag remained set, causing confusion about whether the card still needed attention.

### Solution
Added logic to clear the `needs_review` flag and related metadata after a successful rate card update.

### Files Modified

**`apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`** (updateRateCard function)
```typescript
// Clear the needs_review flag since the rate card has been edited and saved
console.log('Clearing needs_review flag after successful update...');
const { data: currentRateCard } = await supabase
  .from('rate_cards')
  .select('approval_metadata')
  .eq('id', id)
  .single();

if (currentRateCard?.approval_metadata?.needs_review) {
  const updatedMetadata = {
    ...currentRateCard.approval_metadata,
    needs_review: false,
    needs_review_reason: null,
    validation_warnings: null,
    last_reviewed_at: new Date().toISOString()
  };

  await supabase
    .from('rate_cards')
    .update({ approval_metadata: updatedMetadata })
    .eq('id', id);

  console.log('needs_review flag cleared successfully');
}
```

---

## 4. Charge Code Mapping - CSRF Token Fix

### Problem
When creating charge code mappings as an LSP user, requests were failing with "Invalid CSRF token" error. The POST requests to `/api/vendor/charge-code-mappings` were being blocked by CSRF middleware before reaching the server handler.

### Root Cause
The frontend components were using plain `fetch()` calls without including the CSRF token required by the edge-csrf middleware protection.

### Solution
Updated all fetch calls in charge code mapping components to use `fetchWithCsrf` utility which:
1. Fetches a CSRF token from a GET request to `/api/health`
2. Includes the token in the `X-CSRF-Token` header for subsequent mutating requests
3. Includes credentials for cookie-based authentication

### Files Modified

**`apps/web/app/home/[account]/settings/charge-code-mappings/_components/create-edit-mapping-modal.tsx`**
```typescript
import { fetchWithCsrf } from '~/lib/csrf';

// Before
const response = await fetch('/api/vendor/charge-code-mappings', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include',
  body: JSON.stringify({ ...values, account_id: accountId }),
});

// After
const response = await fetchWithCsrf('/api/vendor/charge-code-mappings', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ...values, account_id: accountId }),
});
```

**`apps/web/app/home/[account]/settings/charge-code-mappings/_components/charge-code-mappings-container.tsx`**
- Updated GET query for fetching mappings
- Updated DELETE mutation for removing mappings

---

## 5. Charge Code Mapping Modal - Overflow Fix

### Problem
The modal dialog for adding/editing charge code mappings was too small. The input fields and select boxes were visually protruding beyond the right edge of the dialog box.

### Solution
1. Added `overflow-hidden` to DialogContent, form, FormItem, and SelectTrigger
2. Added explicit `w-full` class to Input component
3. Used `position="popper"` on SelectContent for better positioning
4. Set `max-w-[var(--radix-select-trigger-width)]` to constrain dropdown width

### Files Modified

**`apps/web/app/home/[account]/settings/charge-code-mappings/_components/create-edit-mapping-modal.tsx`**
```tsx
<DialogContent className="sm:max-w-lg overflow-hidden">
  ...
  <Input {...field} disabled={isEditing} className="w-full" />
  ...
  <SelectTrigger className="w-full overflow-hidden">
  ...
  <SelectContent position="popper" className="w-[var(--radix-select-trigger-width)] max-h-80">
```

---

## 6. Charge Code Select - Text Wrapping

### Problem
Long descriptive charge codes were being truncated in the select dropdown, making it impossible to see the full description when selecting a Trizel charge code to map.

### Solution
1. Added `whitespace-normal` to SelectItem to allow text wrapping
2. Added `py-2` for better vertical padding on wrapped items
3. Added `max-h-80` to SelectContent for scrollable dropdown
4. Split display into two styled spans for better readability

### Files Modified

**`apps/web/app/home/[account]/settings/charge-code-mappings/_components/create-edit-mapping-modal.tsx`**
```tsx
<SelectContent position="popper" className="w-[var(--radix-select-trigger-width)] max-h-80">
  {trizelChargeCodes?.map((code) => (
    <SelectItem key={code.id} value={code.id} className="whitespace-normal py-2">
      <span className="font-medium">{code.charge_code}</span>
      <span className="text-muted-foreground"> - {code.description}</span>
    </SelectItem>
  ))}
</SelectContent>
```

---

## 7. Charge Template Tax Display Enhancement

### Problem
In the charge templates tax popover, tax types were displayed only with their code (e.g., "GST", "VAT") without showing the jurisdiction. This made it difficult to distinguish between taxes with the same code from different countries (e.g., Australian GST vs Indian GST).

### Solution
Enhanced the tax display to show:
- First line: Tax code with rate (e.g., "GST (10%)")
- Second line: Full name with jurisdiction (e.g., "Goods and Services Tax (Australia)")

### Files Modified

**`apps/web/app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx`**
```tsx
{availableTaxTypes.map((tax) => {
  const displayName = tax.jurisdiction
    ? `${tax.name} (${tax.jurisdiction.name})`
    : tax.name;
  return (
    <div key={tax.id} className="flex items-center gap-2 p-2 rounded hover:bg-muted cursor-pointer">
      <Checkbox checked={isSelected} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{tax.code}</span>
          <span className="text-xs text-muted-foreground">({tax.default_rate}%)</span>
        </div>
        <div className="text-xs text-muted-foreground truncate">
          {displayName}
        </div>
      </div>
    </div>
  );
})}
```

---

## Testing Checklist

### Rate Card Form & Versioning
- [x] Open rate card creation/edit form
- [x] Verify navigation buttons (Cancel, Back, Next, Submit) are sticky at bottom within content area
- [x] Verify navigation bar does not extend into sidebar area
- [x] Trigger validation errors and verify error panel does not overlap with navigation buttons
- [x] Edit a rate card that has `needs_review` flag set
- [x] Save the rate card and verify `needs_review` flag is cleared
- [x] Create a new version of a rate card and verify all fields are copied correctly
- [x] Check version history displays correctly

### Charge Code Mappings
- [x] Navigate to Settings > Charge Code Mappings as an LSP user
- [x] Click "Add New Mapping"
- [x] Verify modal displays correctly without overflow
- [x] Verify Trizel charge code dropdown shows full descriptions with text wrapping
- [x] Select a vendor charge code and Trizel charge code
- [x] Click "Add Mapping" - should succeed without CSRF errors
- [x] Verify the mapping appears in the list
- [x] Edit an existing mapping - should work correctly
- [x] Delete a mapping - should work correctly

### Charge Template Taxes
- [x] Navigate to Charge Templates
- [x] Create or edit a charge template
- [x] Click the tax button on any charge line
- [x] Verify tax types show code, rate, full name, and jurisdiction
- [x] Verify taxes from different jurisdictions are distinguishable
- [x] Select a tax and verify it's applied correctly

---

## Related Files

### Rate Card Files
- `apps/web/app/home/[account]/rate-cards/_components/rate-card-creation-form.tsx` - Rate card form with sticky navigation
- `apps/web/app/home/[account]/rate-cards/_components/validation-error-summary.tsx` - Validation error panel positioning
- `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` - Rate card server actions including needs_review clearing
- `apps/web/supabase/migrations/20251202084246_fix_submit_rate_card_approval_search_path.sql` - SQL function fixes

### Charge Code Mapping Files
- `apps/web/lib/csrf.ts` - CSRF token utility functions
- `apps/web/middleware.ts` - CSRF middleware configuration
- `apps/web/app/api/vendor/charge-code-mappings/route.ts` - API routes for charge code mappings
- `apps/web/app/api/admin/charge-codes/route.ts` - API route for fetching charge codes
- `apps/web/app/home/[account]/settings/charge-code-mappings/_components/create-edit-mapping-modal.tsx` - Mapping modal with CSRF and UI fixes
- `apps/web/app/home/[account]/settings/charge-code-mappings/_components/charge-code-mappings-container.tsx` - Container with CSRF fixes

### Charge Template Files
- `apps/web/app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx` - Tax display enhancement
