# Specification: Rate Card Upload Fixes

## Goal
Fix six critical issues with the rate card CSV upload functionality to improve data accuracy, user feedback, and validation for UOM parsing, duplicate charge handling, date timezone shifts, upload progress, validation errors, and charge-specific currencies.

## User Stories
- As a vendor, I want to upload rate cards with different UOMs for the same charge code so that I can accurately represent charges measured in different units
- As a user, I want to see upload progress and validation errors clearly so that I can identify and fix issues before data is committed

## Specific Requirements

**Issue 1: UOM Support in CSV Upload**
- Parse Row 2 as UOM values in DPWorld format CSV files
- Row structure: Row 1 = Charge codes, Row 2 = UOM values, Row 3 = Headers, Row 4+ = Data
- Create `chargeCodeUOMs` mapping object similar to existing `chargeCodeNames` mapping
- Extend `ParsedCharge` interface to include `uom?: string` property
- Update `createRateCardsInDatabase()` to store UOM in `rate_card_charges.uom` column
- Fall back to default UOM when Row 2 is missing or empty for a charge column

**Issue 2: Duplicate Charge Codes with Different UOMs**
- Allow same charge code to appear multiple times with different UOMs for the same lane pair
- Only reject when BOTH charge code AND UOM are identical for the same lane pair
- Update database uniqueness constraint to be on `(lane_pair_id, charge_code_id, uom)` tuple
- Modify `validate_charge_code_uniqueness_v2()` trigger function accordingly
- Generate composite key `${chargeCode}_${uom}` for client-side deduplication during parsing

**Issue 3: Date Timezone Fix**
- Current bug: `date.toISOString().split('T')[0]` in `parseDate()` causes UTC conversion shifting dates
- Fix: Build date string directly from parsed components without using `toISOString()`
- Solution pattern: `${year}-${month.padStart(2,'0')}-${day.padStart(2,'0')}`
- Affected formats: DD-Mon-YY (01-Aug-25), DD/MM/YYYY, YYYY-MM-DD
- Ensure 01-Aug-25 becomes 2025-08-01, not 2025-07-31

**Issue 4: Upload Progress Notification**
- Add progress state: `{ current: number, total: number, status: string }` to upload component
- Show non-intrusive progress indicator during batch processing: "Processing batch X of Y..."
- Display completion notification with count of uploaded items
- Show warning notification if some items failed with link to view details
- Consider disabling form interactions during batch processing with "Upload in progress..." message

**Issue 5: Validation Error Reporting**
- Create new validation service at `_lib/rate-card-validation.ts`
- Validate UN/LOCODE format for ports: 2-letter country + 3 alphanumeric location code
- Validate carriers against `carriers` table, currencies against `currencies` table
- Validate incoterms against `inco_terms` table
- Return structured validation errors per row/field with specific messages like "CNKNS is not a valid UN/LOCODE"
- Add "Warnings" tab to preview component showing validation issues
- Option A: Block upload in preview until errors fixed; Option B: Allow with `needs_review` flag

**Issue 6: Charge-Specific Currency**
- Use currency from charge column, not lane-level currency
- Currency column mapping: ORG Currency (1000-1999), PTP Currency (2000-2999), Destination Charge Currency (3000-3999)
- Handle column name variations: "PTP  Currency" (double space) vs "PTP Currency"
- Ensure `charge.currency` is correctly set per charge before database insertion
- Fallback chain: `charge.currency || lanePair.currency || rateCard.currency || 'USD'`
- Update preview to display charges grouped by currency when multi-currency

## Existing Code to Leverage

**`/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`**
- Contains `parseCSVContent()`, `parseCSVRows()`, `groupRateCardData()`, `createRateCardsInDatabase()`
- Already has `chargeCodeNames` mapping pattern to follow for UOM mapping
- `ParsedCharge` interface already has optional `currency` field
- `parseDate()` function at line 265 is the source of timezone bug
- `isChargeCodeColumn()` helper identifies numeric charge code columns

**`/apps/web/supabase/migrations/20250731053449_add_charge_name_column.sql`**
- Contains current `validate_charge_code_uniqueness_v2()` trigger function
- Already validates by `(lane_pair_id, charge_code_id, uom)` for "Other" charges
- Pattern to follow for updating uniqueness constraint

**`/apps/web/app/admin/locations/_lib/utils/unlocode-parser.ts`**
- Contains `parseUnlocodeCSV()` with progress callback pattern
- Has `validateCountryCodes()` for validating locations
- Pattern: `onProgress(progress, message)` for progress reporting

**`/apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx`**
- Contains `ValidationWarning` interface with type, message, count
- Already shows warnings for missing transit time, unmapped charges, date validity
- Uses `Alert` component pattern from `@kit/ui/alert`

**`/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx`**
- Batch processing loop already exists with `BATCH_SIZE = 5`
- Uses `toast.loading()`, `toast.dismiss()`, `toast.success()` pattern
- Has `currentToastId` for managing toast state during upload

## Out of Scope
- Changing the overall CSV format structure beyond adding Row 2 for UOM
- Creating a new UI for editing validation errors inline
- Real-time collaborative editing of rate cards during upload
- Support for Excel-specific formulas or macros in uploaded files
- Automatic correction or suggestion of invalid port codes
- Historical audit trail for validation errors
- Email notifications for upload completion
- Rate card versioning or diff comparison during upload
- Multi-file upload in a single session
- Custom UOM definitions beyond what exists in the database
