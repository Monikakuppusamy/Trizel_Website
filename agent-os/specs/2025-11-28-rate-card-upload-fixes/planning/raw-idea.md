# Rate Card Upload Fixes

## Overview
Fix 6 issues with the rate card upload functionality:

## Issue 1: UOM Support in CSV Upload
- Current: UOM defaults to "per container" or similar
- Required: Parse UOM from CSV
- CSV Format change:
  - Row 1: Charge codes (1024, 1027, 1014, etc.)
  - Row 2: UOM values (Per Container, Per BL, Per CBM, etc.)
  - Row 3: Headers (Column names)
  - Row 4+: Data values

## Issue 2: Duplicate Charge Codes with Different UOMs
- Current: System rejects duplicate charge codes (e.g., 1014 appearing 3 times)
- Required: Allow same charge code with different UOMs
- Only reject when BOTH charge code AND UOM are identical for same lane pair
- Example: 1014 (Per Container), 1014 (Per BL), 1014 (Per CBM) should all be valid

## Issue 3: Date Timezone Shift
- Current: Dates like 01-Aug-25 become 31/07/2025 (shifted by 1 day)
- Root cause: UTC timezone conversion
- Required: Parse dates as local dates without timezone conversion
- Keep exact date from CSV

## Issue 4: Background Upload Progress
- Current: No notification when background upload completes
- Problem: User might start editing before all lane pairs are uploaded
- Required: Non-intrusive progress indicator
- Options: Progress badge, notification on completion, or disable editing until complete

## Issue 5: Validation Error Reporting
- Current: Unmatched data (wrong port codes like CNKNS vs CNCZN) silently fails
- Required:
  - Validate all data (ports, carriers, currencies, incoterms)
  - Block import in preview section until fixed
  - OR allow import with "Needs Review" flag (can't be approved until fixed)
  - Show specific errors: "CNKNS is not a valid UN/LOCODE"

## Issue 6: Charge-Specific Currency
- Current: Currency from first lane pair used for all charges
- Example: Charge 2038 in USD for lane 1&2, EUR for lane 3&4 - all show as USD
- Required: Use the currency defined for each specific charge, not lane-level currency

## Files involved:
- /apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
- /apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts
- /apps/web/app/home/[account]/rate-cards/_components/ (various upload components)
