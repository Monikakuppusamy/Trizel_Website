# Rate Card ID Generation Strategy - Summary

## Overview

I've designed and implemented a comprehensive rate card ID generation strategy that provides meaningful, human-readable identifiers while maintaining uniqueness and supporting various business scenarios.

## Key Design Decisions

### 1. Format Structure
```
{PREFIX}-{ACCOUNT_CODE}-{CUSTOMER_CODE}-{DATE}-{SEQUENCE}
```

### 2. Prefix Types
- **LSP**: LSP-created rate cards (general catalog)
- **VRC**: Vendor Rate Cards (submitted to specific customers)
- **SRC**: Shipper Rate Cards (internal use)
- **TMP**: Template rate cards (future use)

### 3. Examples

#### LSP Upload (No Initial Customer)
```
LSP-MAERSK-20250113-001
LSP-FEDEX-20250113-002
LSP-DHL-20250114-001
```

#### Vendor Upload (For Specific Customer)
```
VRC-FEDEX-NIKE-20250113-001
VRC-UPS001-APPLE-20250113-001
VRC-MAERSK-ADIDAS-20250113-002
```

#### Shipper Internal Rate Cards
```
SRC-NIKE-20250113-001
SRC-APPLE-20250113-001
```

## Implementation Components

### 1. **Rate Card ID Generator** (`rate-card-id-generator.ts`)
- Main generation logic with both sequential and random options
- Parsing and validation functions
- Display formatting utilities

### 2. **Rate Card ID Field Component** (`rate-card-id-field.tsx`)
- React component for rate card forms
- Auto-generation on mount
- Regenerate button with visual feedback
- Toggle between sequential/random generation

### 3. **Database Migration** (`20250114000000_update_rate_card_id_format.sql`)
- Validation constraints supporting both old and new formats
- Generated columns for efficient filtering
- Helper functions for parsing IDs
- View for easy querying with parsed components

### 4. **Unit Tests** (`rate-card-id-generator.test.ts`)
- Comprehensive test coverage
- Edge case handling
- Format validation

## Benefits

### 1. **Immediate Context**
- Instantly identifies the source (LSP/Vendor/Shipper)
- Shows the account/vendor code
- Displays customer association for vendor rate cards
- Includes creation date

### 2. **Better Organization**
- Natural alphabetical sorting by type
- Chronological ordering within same account
- Easy grouping by prefix or account code

### 3. **Improved Search & Filter**
- Filter by prefix: `WHERE rate_card_id LIKE 'VRC-%'`
- Filter by account: `WHERE rate_card_id LIKE '%-FEDEX-%'`
- Filter by date: `WHERE rate_card_date = '20250113'`

### 4. **Audit Trail**
- Creation date embedded in ID
- Sequential numbering shows order of creation
- No reliance on timestamps

### 5. **Human Readable**
- Display format: `VRC FEDEX → NIKE (2025-01-13 #001)`
- Clear vendor-to-customer relationships
- No cryptic timestamps or random strings

## Usage Guidelines

### Sequential vs Random Generation

**Use Sequential When:**
- Single user creating rate cards
- Need strict ordering
- Low concurrency environment

**Use Random When:**
- Bulk imports
- Multiple users creating simultaneously
- High-volume scenarios

### ID Components

1. **Account Code**
   - Priority: vendor_code > account_slug > account_name (first 8 chars)
   - Always uppercase alphanumeric
   - Examples: FEDEX, MAERSK, UPS001

2. **Customer Code**
   - Only for vendor rate cards
   - Uses customer account slug
   - Indicates target customer

3. **Date Component**
   - Format: YYYYMMDD
   - Always current date at creation
   - Enables chronological sorting

4. **Sequence**
   - 3-digit sequential (001-999) or 4-char random
   - Resets daily for sequential
   - Ensures uniqueness

## Migration Path

### For New Rate Cards
- Automatically use new format
- No manual ID entry needed
- Auto-generation in forms

### For Existing Rate Cards
- Keep existing IDs unchanged
- Display logic handles both formats
- Database constraints support legacy format

## Future Enhancements

1. **Version Suffix**: `-V2`, `-V3` for rate card versions
2. **Region Codes**: Add geographic identifiers
3. **Service Types**: Include service type codes (AIR, SEA, ROAD)
4. **Template Prefix**: TMP for template rate cards

## Implementation Checklist

- [x] Core ID generation logic
- [x] React form component
- [x] Database migration with validation
- [x] Unit tests
- [x] Documentation
- [ ] Update rate card creation form
- [ ] Update bulk import functions
- [ ] Update display components
- [ ] Deploy and test