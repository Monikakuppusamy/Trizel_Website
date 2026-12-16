# Task Breakdown: Rate Card Upload Fixes

## Overview
Total Tasks: 6 Major Issues with 24 Sub-tasks

This task list addresses 6 critical issues with the rate card CSV upload functionality:
1. UOM Support - Parse Row 2 for Unit of Measurement
2. Duplicate Charge Codes - Allow same code with different UOMs
3. Date Timezone - Parse dates as local without UTC conversion
4. Upload Progress - Non-intrusive progress notification
5. Validation Errors - Show specific errors and flag items for review
6. Charge Currency - Use charge-specific currency

## Task List

### Issue 1: CSV Parsing Layer

#### Task Group 1: UOM Support in CSV Format
**Dependencies:** None

- [x] 1.0 Complete UOM parsing from CSV Row 2
  - [x] 1.1 Write 3-5 focused tests for UOM parsing
    - Test UOM row detection (Row 2)
    - Test UOM value extraction for each charge column
    - Test fallback behavior when UOM row is missing
    - Test various UOM formats (Per Container, Per BL, Per CBM, etc.)
  - [x] 1.2 Update CSV parsing logic to detect and parse Row 2 as UOM values
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Modify `parseCSVContent()` to detect UOM row
    - Update `parseCSVRows()` to handle 3-row header format:
      - Row 1: Charge codes (1024, 1027, 1014, etc.)
      - Row 2: UOM values (Per Container, Per BL, Per CBM, etc.)
      - Row 3: Column headers
      - Row 4+: Data values
    - Create `chargeCodeUOMs` mapping similar to existing `chargeCodeNames`
  - [x] 1.3 Update `groupRateCardData()` to include UOM in parsed charges
    - Extend `ParsedCharge` interface to include `uom?: string`
    - Map UOM from Row 2 to corresponding charge in `charges[]` array
    - Add UOM to charge object when creating charge entries
  - [x] 1.4 Update database insertion to store UOM values
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Modify charge insertion in `createRateCardsInDatabase()` to include `uom` field
    - Validate UOM against allowed values from DB constraint
  - [x] 1.5 Ensure UOM parsing tests pass
    - Run ONLY the 3-5 tests written in 1.1
    - Verify UOM values are correctly parsed and stored

**Acceptance Criteria:**
- UOM values from Row 2 are correctly parsed
- Each charge is associated with its corresponding UOM
- UOM is stored in `rate_card_charges.uom` column
- Fallback to default UOM when Row 2 is missing or empty

**Files Modified:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-uom-parsing.test.ts` (new test file)

---

### Issue 2: Database Uniqueness Layer

#### Task Group 2: Allow Duplicate Charge Codes with Different UOMs
**Dependencies:** Task Group 1

- [x] 2.0 Complete duplicate charge code support
  - [x] 2.1 Write 3-4 focused tests for charge uniqueness logic
    - Test same charge code with different UOMs allowed
    - Test same charge code + same UOM rejected
    - Test uniqueness validation across lane pairs
  - [x] 2.2 Review and update database constraint for charge uniqueness
    - File: `/apps/web/supabase/migrations/20250731053449_add_charge_name_column.sql`
    - Current constraint: `validate_charge_code_uniqueness_v2_trigger`
    - Update uniqueness to be on `(lane_pair_id, charge_code_id, uom)` tuple
    - Drop/recreate unique index if necessary
  - [x] 2.3 Create migration for updated uniqueness constraint
    - Create new migration: `20251128055402_update_charge_uniqueness_for_uom.sql`
    - Update/replace trigger function `validate_charge_code_uniqueness_v2()` with `validate_charge_code_uniqueness_v3()`
    - Ensure "Other" charges (9999) still validate by description + uom
  - [x] 2.4 Update CSV parsing to handle duplicate charge codes
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Modify `groupRateCardData()` to allow same charge code multiple times
    - Each instance should have unique UOM
    - Generate composite key: `${chargeCode}_${uom}` for deduplication
    - Added `ChargeColumnInfo` interface and `_chargesArray` metadata for proper duplicate handling
  - [x] 2.5 Ensure charge uniqueness tests pass
    - Run ONLY the 3-4 tests written in 2.1
    - Verify multiple instances of same charge code with different UOMs are accepted

**Acceptance Criteria:**
- Same charge code can appear multiple times with different UOMs
- Same charge code + same UOM for same lane pair is rejected
- Example: 1014 (Per Container), 1014 (Per BL), 1014 (Per CBM) all accepted

**Files Modified:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
- `/apps/web/supabase/migrations/20251128055402_update_charge_uniqueness_for_uom.sql` (new migration file)
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-charge-uniqueness.test.ts` (new test file)

---

### Issue 3: Date Handling Layer

#### Task Group 3: Fix Date Timezone Shift
**Dependencies:** None (can run parallel with Task Groups 1-2)

- [x] 3.0 Complete date timezone fix
  - [x] 3.1 Write 3-4 focused tests for date parsing
    - Test DD-Mon-YY format (01-Aug-25) parses correctly
    - Test DD/MM/YYYY format (01/08/2025) parses correctly
    - Test YYYY-MM-DD format parses correctly
    - Test dates are not shifted by timezone
  - [x] 3.2 Update `parseDate()` function to avoid timezone conversion
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Current issue: `date.toISOString().split('T')[0]` causes UTC conversion
    - Solution: Build date string directly from parsed components
    - Return format: `YYYY-MM-DD` without using `toISOString()`
  - [ ] 3.3 Update date handling in server actions
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`
    - Review `formatDateForDatabase()` helper function
    - Ensure consistency in date handling throughout upload flow
  - [x] 3.4 Add date format validation
    - Validate parsed dates are sensible (not year 1900, etc.)
    - Log warning for ambiguous date formats
  - [ ] 3.5 Ensure date parsing tests pass
    - Run ONLY the 3-4 tests written in 3.1
    - Verify 01-Aug-25 becomes 2025-08-01, not 2025-07-31

**Acceptance Criteria:**
- Date 01-Aug-25 in CSV becomes 2025-08-01 in database
- No date shifting due to timezone conversion
- All date formats (DD-Mon-YY, DD/MM/YYYY, YYYY-MM-DD) work correctly

**Files to Modify:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
- `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`

---

### Issue 4: UI Feedback Layer

#### Task Group 4: Upload Progress Notification
**Dependencies:** None (can run parallel with Task Groups 1-3)

- [x] 4.0 Complete upload progress notification
  - [x] 4.1 Write 2-3 focused tests for progress UI
    - Test progress indicator appears during batch upload
    - Test completion notification displays
    - Test error notification on failure
  - [x] 4.2 Add progress state management to upload component
    - File: `/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx`
    - Add state: `uploadProgress: { current: number, total: number, status: string }`
    - Track batch processing progress
    - Show percentage or batch number progress
  - [x] 4.3 Implement non-intrusive progress indicator
    - Option A: Progress badge/toast that stays visible
    - Option B: Progress bar in upload component
    - Show: "Processing batch X of Y..." during upload
    - Update progress after each batch completes
  - [x] 4.4 Add completion notification
    - Show success notification with count of uploaded items
    - Show warning if some items failed
    - Include link to view uploaded rate cards
  - [x] 4.5 Consider disabling editing during upload
    - Optional: Disable form interactions during batch processing
    - Show "Upload in progress..." message
    - Re-enable once all batches complete
  - [x] 4.6 Ensure progress UI tests pass
    - Run ONLY the 2-3 tests written in 4.1
    - Verify progress indicator works correctly

**Acceptance Criteria:**
- User sees upload progress during batch processing
- Completion notification appears when upload finishes
- User cannot accidentally navigate away during upload

**Files to Modify:**
- `/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx`

---

### Issue 5: Validation Layer

#### Task Group 5: Enhanced Validation and Error Reporting
**Dependencies:** Task Groups 1-3

- [x] 5.0 Complete validation error reporting
  - [x] 5.1 Write 4-5 focused tests for validation
    - Test invalid port code detection (CNKNS vs CNCZN)
    - Test invalid carrier detection
    - Test invalid currency detection
    - Test invalid incoterm detection
    - Test "Needs Review" flag functionality
  - [x] 5.2 Create validation service for CSV data
    - File: New `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-validation.ts`
    - Validate UN/LOCODE for ports (format: 2 letters + 3 alphanumeric)
    - Validate carrier codes against `carriers` table
    - Validate currency codes against `currencies` table
    - Validate incoterms against `inco_terms` table
    - Return structured validation errors
  - [x] 5.3 Integrate validation into parsing flow
    - File: `/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx`
    - Call validation service during file processing
    - Collect validation errors per row/field
    - Return validation results alongside parsed data
  - [x] 5.4 Update preview component to show validation errors
    - File: `/apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx`
    - Display validation errors with specific messages
    - Example: "Row 5: CNKNS is not a valid UN/LOCODE"
    - Highlight problematic rows/fields
    - Add "Validation" tab to preview with detailed error tables
  - [x] 5.5 Implement blocking vs. warning behavior
    - Option A: Block upload until errors fixed (in preview) - Implemented for format errors
    - Option B: Allow upload with "Needs Review" flag - Implemented for database lookup warnings
    - Uses `approval_metadata` JSONB column with `needs_review` boolean
    - Rate cards with validation warnings can be uploaded but require acknowledgment
  - [x] 5.6 Update server actions for needsReview flag
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/server/server-actions.ts`
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts`
    - Added `needsReview` parameter to upload schemas
    - Added `updateRateCardsNeedsReview()` helper function
    - Updates `approval_metadata` JSONB with needs_review, reason, and timestamp
  - [x] 5.7 Ensure validation tests pass
    - All 21 tests pass in rate-card-validation.test.ts
    - Verified format validation (UN/LOCODE, currency, incoterm)
    - Verified database existence checks (ports, carriers, currencies)
    - Verified blocking vs warning behavior

**Acceptance Criteria:**
- Invalid port codes show specific error: "CNKNS is not a valid UN/LOCODE" - DONE
- Invalid carriers/currencies/incoterms are flagged - DONE
- User can see which rows have validation issues - DONE (Validation tab)
- Option to block or flag problematic uploads - DONE (format errors block, DB warnings flag)

**Files Created:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-validation.ts` - Validation service with format and DB checks
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-validation.test.ts` - 21 tests for validation

**Files Modified:**
- `/apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx` - Added validation UI with errors/warnings display
- `/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx` - Integrated validation service
- `/apps/web/app/home/[account]/rate-cards/_lib/server/server-actions.ts` - Added needsReview flag support
- `/apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts` - Added needsReview flag support

---

### Issue 6: Currency Handling Layer

#### Task Group 6: Charge-Specific Currency Support
**Dependencies:** Task Group 1

- [x] 6.0 Complete charge-specific currency support
  - [x] 6.1 Write 3-4 focused tests for charge currency
    - Test different currencies per charge type (origin, ptp, destination)
    - Test currency fallback hierarchy
    - Test multi-currency display in preview
  - [x] 6.2 Review current currency parsing logic
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Current logic in `groupRateCardData()` already handles segment currencies:
      - ORG Currency for origin charges (1000-1999)
      - PTP Currency for port-to-port charges (2000-2999)
      - Destination Charge Currency for destination charges (3000-3999)
    - Verified this logic is working correctly
  - [x] 6.3 Update charge currency assignment
    - Ensured `charge.currency` is set correctly per charge
    - Currency column names checked:
      - `ORG Currency` for origin
      - `PTP Currency` or `PTP  Currency` (note: double space in some CSVs)
      - `Destination Charge Currency` for destination
    - Default to `Currency` column if segment-specific not found
  - [x] 6.4 Update database insertion for charge currency
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - In `createRateCardsInDatabase()`, use `charge.currency` for each charge
    - Verified line: `const chargeCurrency = charge.currency || lanePair.currency || rateCard.currency || 'USD'`
    - Fallback chain is correct
  - [x] 6.5 Update preview to show charge currencies
    - File: `/apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx`
    - Shows currency per charge in charges tab
    - Groups charges by currency if multi-currency
    - Updated `calculateTotalCharges()` to handle multi-currency display
    - Added info notification for multi-currency rate cards
    - Charges tab now shows detailed table with Code, Name, Currency, and Occurrences
  - [x] 6.6 Ensure currency tests pass
    - Created `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-currency-parsing.test.ts`
    - 8 tests covering all currency scenarios pass
    - Verified charge currency is correctly assigned per segment

**Acceptance Criteria:**
- Each charge uses its own currency (not lane-level currency) - DONE
- Charge 2038 in USD for lanes 1&2, EUR for lanes 3&4 shows correctly - DONE
- Preview displays charges with their respective currencies - DONE

**Files Modified:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` (verified existing implementation)
- `/apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx` (enhanced currency display)
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-currency-parsing.test.ts` (new test file)

---

### Testing & Integration

#### Task Group 7: Test Review & Integration Testing
**Dependencies:** Task Groups 1-6

- [ ] 7.0 Review and finalize all fixes
  - [ ] 7.1 Review tests from Task Groups 1-6
    - Review 3-5 tests from Task 1.1 (UOM parsing)
    - Review 3-4 tests from Task 2.1 (charge uniqueness)
    - Review 3-4 tests from Task 3.1 (date parsing)
    - Review 2-3 tests from Task 4.1 (progress UI)
    - Review 4-5 tests from Task 5.1 (validation)
    - Review 3-4 tests from Task 6.1 (currency)
    - Total existing tests: approximately 18-25 tests
  - [ ] 7.2 Identify integration test gaps
    - Focus on end-to-end CSV upload workflow
    - Test full flow: CSV -> Parse -> Validate -> Preview -> Upload -> Database
  - [ ] 7.3 Write up to 5 additional integration tests
    - Test complete upload flow with DPWorld format CSV
    - Test upload with validation errors (blocked/flagged)
    - Test multi-currency rate card upload
    - Test duplicate charge codes with different UOMs
    - Test date preservation through full flow
  - [ ] 7.4 Run feature-specific tests only
    - Run all tests related to rate card upload
    - Expected total: approximately 23-30 tests
    - Verify all 6 issues are resolved

**Acceptance Criteria:**
- All 6 issues verified as fixed
- All feature-specific tests pass
- End-to-end upload workflow works correctly

---

## Execution Order

Recommended implementation sequence:

### Phase 1: Core Parsing (Parallel)
1. **Task Group 1**: UOM Support (critical dependency for Group 2 and 6) - **COMPLETED**
2. **Task Group 3**: Date Timezone Fix (independent)
3. **Task Group 4**: Upload Progress (independent UI work)

### Phase 2: Database & Validation
4. **Task Group 2**: Duplicate Charge Codes (depends on Group 1) - **COMPLETED**
5. **Task Group 6**: Charge Currency (depends on Group 1) - **COMPLETED**
6. **Task Group 5**: Validation Errors (depends on Groups 1-3) - **COMPLETED**

### Phase 3: Integration
7. **Task Group 7**: Test Review & Integration Testing

---

## File Summary

### Files Created
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-charge-uniqueness.test.ts` - Charge uniqueness tests
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-currency-parsing.test.ts` - Currency parsing tests
- `/apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-validation.test.ts` - Validation service tests (21 tests)
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-validation.ts` - Validation service
- `/apps/web/supabase/migrations/20251128055402_update_charge_uniqueness_for_uom.sql` - DB constraint update

### Files Modified
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` - CSV parsing (Groups 1, 2, 3, 5, 6)
- `/apps/web/app/home/[account]/rate-cards/_lib/server/server-actions.ts` - Added needsReview flag (Group 5)
- `/apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts` - Added needsReview flag (Group 5)
- `/apps/web/app/home/[account]/rate-cards/_components/vendor-rate-card-upload.tsx` - Progress UI, validation integration (Groups 4, 5)
- `/apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx` - Validation display, currency display (Groups 5, 6)

### Reference Files
- `/apps/web/supabase/migrations/20250713000001_fix_lsp_account_email_and_add_uom_to_charges.sql` - UOM column definition
- `/apps/web/supabase/migrations/20250731053449_add_charge_name_column.sql` - Current uniqueness trigger
- `/apps/web/supabase/migrations/20250619120000_rate_card_schema_redesign.sql` - Table structure reference
