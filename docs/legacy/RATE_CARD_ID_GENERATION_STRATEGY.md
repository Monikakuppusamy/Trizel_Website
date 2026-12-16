# Rate Card ID Generation Strategy

## Overview

We've implemented a meaningful rate card ID generation system that provides better identification and organization compared to random strings.

## ID Format

```
{PREFIX}-{ACCOUNT_CODE}-{DATE}-{SEQUENCE}
```

### Components:

1. **PREFIX** (3 chars): Identifies the type of rate card
   - `LSP` - LSP Rate Card
   - `VRC` - Vendor Rate Card
   - `SRC` - Shipper Rate Card

2. **ACCOUNT_CODE** (3-10 chars): Short code derived from account name/slug
   - Examples: `MAERSK`, `FEDEX`, `NIKE`
   - Removes common suffixes like "logistics", "shipping", "corp"
   - Takes first part of hyphenated names

3. **DATE** (8 chars): YYYYMMDD format
   - Helps with chronological organization
   - Easy to identify when created

4. **SEQUENCE** (3 digits): Sequential number for uniqueness
   - Padded with zeros (001, 002, etc.)
   - Resets daily per account

## Examples

### LSP Rate Cards
```
LSP-MAERSK-20250113-001
LSP-FEDEX-20250113-002
LSP-FEDEX-20250114-001  (new day, sequence resets)
```

### Vendor Rate Cards (with customer association)
```
VRC-FEDEX-NIKE-20250113-001    (FedEx rate card for Nike)
VRC-UPS-APPLE-20250113-001     (UPS rate card for Apple)
```

### Shipper Internal Rate Cards
```
SRC-NIKE-20250113-001
SRC-APPLE-20250113-001
```

## Benefits

1. **Meaningful Identification**
   - Instantly know who created it
   - See vendor-customer relationships
   - Know when it was created

2. **Better Organization**
   - Natural sorting by type, account, and date
   - Easy filtering by prefix
   - Logical grouping of related rate cards

3. **Human Readable**
   - No cryptic timestamps
   - Clear structure
   - Easy to communicate

4. **Collision Resistant**
   - Sequential numbers prevent duplicates
   - Date component spreads IDs across time
   - Account code provides namespace isolation

## Implementation

The system is implemented in:
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-id-generator.ts`

Key functions:
- `generateRateCardId()` - Main ID generation
- `generateVendorRateCardId()` - For vendor-customer associations
- `parseRateCardId()` - Extract components from ID
- `formatRateCardIdDisplay()` - Human-readable format

## Display Format

IDs can be displayed in a more readable format:
- `LSP-MAERSK-20250113-001` → `LSP MAERSK (2025-01-13 #001)`
- `VRC-FEDEX-NIKE-20250113-001` → `VRC FEDEX → NIKE (2025-01-13 #001)`

## Future Enhancements

1. **Region/Route Codes**: Could add origin-destination codes for lane-specific rate cards
2. **Version Tracking**: Could incorporate version numbers for rate card updates
3. **Custom Prefixes**: Allow businesses to define their own prefixes