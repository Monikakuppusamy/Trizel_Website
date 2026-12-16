# Rate Card Creation

## Creation Paths

There are four ways a rate card enters the system:

1. **Manual UI creation** -- LSP or shipper fills in a form with lane pairs and charges
2. **CSV/Excel bulk upload** -- parsed, validated, and stored via the upload pipeline
3. **LSP direct upload** -- vendor uploads a rate card and assigns it to specific customers
4. **Partner rate cards** -- subcontractor/partner uploads through a separate partner interface

## Path 1: Manual UI Creation

### Step-by-Step Flow

1. User navigates to Rate Cards section (`/home/[account]/rate-cards`)
2. Clicks "Create Rate Card" button
3. Form opens: `rate-card-creation-form.tsx` or `rate-card-creation-form-optimized.tsx`
4. User fills in:
   - Rate card name
   - Effective dates (from/to)
   - Base currency
   - Carrier selection (via `carrier-search-select.tsx`)
5. User adds lane pairs via `lane-pairs-edit-accordion.tsx`:
   - Service scope selection (DOOR_TO_DOOR, etc.)
   - Location fields via `location-search-select.tsx` (searches UN/LOCODE database)
   - Container type/size
   - Transport mode
   - Transit time
6. For each lane pair, user adds charges via `charges-grid-editor.tsx`:
   - Charge code from `charge-code-select.tsx` (searches `charge_codes` master data)
   - Amount, currency, segment, min/max
7. Rate card saved as `draft` status
8. User can submit for approval when ready

### Key Components

| Component | File | Purpose |
|-----------|------|---------|
| Creation form | `_components/rate-card-creation-form.tsx` | Main form with all fields |
| Optimized form | `_components/rate-card-creation-form-optimized.tsx` | Performance-optimized variant |
| Lane pair editor | `_components/lane-pairs-edit-accordion.tsx` | Expandable lane pair editing |
| Charges editor | `_components/charges-grid-editor.tsx` | Grid-based charge entry |
| Charge code select | `_components/charge-code-select.tsx` | Searchable charge code dropdown |
| Location search | `_components/location-search-select.tsx` | UN/LOCODE location search |
| Carrier search | `_components/carrier-search-select.tsx` | Carrier lookup |
| Lane validity | `_components/lane-validity-fields-fixed.tsx` | Date range fields per lane |
| Spot rate dialog | `_components/create-spot-rate-dialog.tsx` | Quick spot rate creation |

### Server Actions

**Primary actions file**: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`

Key actions:
- `createRateCardAction` -- creates the rate card header
- `addLanePairAction` -- adds a lane pair to an existing rate card
- `addChargeAction` -- adds a charge to a lane pair
- `updateRateCardAction` -- updates rate card metadata
- `deleteRateCardAction` -- soft-deletes a rate card

**LSP-specific actions**: `apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts`

## Path 2: CSV/Excel Bulk Upload

### Upload Pipeline

```mermaid
flowchart LR
    A[User selects file] --> B[parseCSVContent]
    B --> C[groupRateCardData]
    C --> D[Template matching]
    D --> E[createRateCardsInDatabase]
    E --> F[Rate card saved as draft]
```

### Processing Steps

1. **File selection**: User uploads CSV/Excel via `excel-upload.tsx` or `excel-upload-wrapper.tsx`
2. **Parsing**: `rate-card-upload.ts` contains `parseCSVContent()` which reads the file and maps columns:
   - Rate Card Name, Supplier Code, Forwarder Name
   - Origin Country/Location/Port, Destination Country/Location/Port
   - Service Type, Container Type, Currency
   - Valid From, Valid To, Transit Time
   - Base Rate, BAF, CAF, PSS, THC Origin, THC Destination, etc.
3. **Grouping**: `groupRateCardData()` groups rows by rate card name + supplier, creating one `ParsedRateCard` per group, each with multiple `ParsedLanePair` entries
4. **Template matching**: If charge templates exist, the system matches uploaded charges against templates via `createTemplateMatchingService()`
5. **Database insertion**: `createRateCardsInDatabase()` creates:
   - `rate_cards` record with generated ID
   - `rate_card_lane_pairs` for each lane
   - `rate_card_charges` for each charge per lane
   - `rate_card_summaries` for pre-calculated totals

### Rate Card ID Generation

File: `apps/web/app/home/[account]/rate-cards/_lib/rate-card-id-generator.ts`

Format: `{PREFIX}-{ACCOUNT_CODE}-{DATE}-{SEQUENCE}`

| Prefix | Meaning | Example |
|--------|---------|---------|
| `LSP` | LSP rate card | `LSP-MAERSK-20250113-001` |
| `VRC` | Vendor rate card | `VRC-FEDEX-NIKE-20250113-001` |
| `SRC` | Shipper rate card | `SRC-NIKE-20250113-001` |

The generator:
1. Creates an account code from the slug (first word, uppercase, max 10 chars)
2. Formats date as YYYYMMDD
3. Queries the database for the highest existing sequence for that prefix
4. Increments the sequence

For vendor rate cards with customer association: `VRC-{VENDOR}-{CUSTOMER}-{DATE}-{SEQUENCE}`

### CSV Column Mapping

The `RateCardRow` interface defines expected columns:

```
Rate Card Name | Supplier Code | Forwarder Name | Agreement Type
Origin Country | Origin Location | Origin Port
Destination Country | Destination Location | Destination Port
Service Type | Container Type | Incoterm | Currency
Transit Time (Days) | Valid From | Valid To
Base Rate | BAF | CAF | PSS | THC Origin | THC Destination
Documentation Fee | Customs Clearance | Security Fee | Other Charges
Notes
```

Each charge column (Base Rate, BAF, etc.) maps to a charge with an appropriate segment:
- Base Rate, BAF, CAF, PSS --> PTP segment
- THC Origin --> ORG segment
- THC Destination --> DEST segment
- Documentation Fee, Customs Clearance --> DEST or MGMT segment

### Upload Variants

| File | Purpose |
|------|---------|
| `_lib/rate-card-upload.ts` | Core upload parsing logic |
| `_lib/server/rate-card-bulk-import-fixed.ts` | Bulk import with fixes |
| `_lib/server/fast-upload-actions.ts` | Optimized upload for large files |
| `_lib/server/upload-job-actions.ts` | Async upload job management |
| `_components/excel-upload.tsx` | Basic upload UI |
| `_components/excel-upload-wrapper.tsx` | Enhanced upload with preview |
| `_components/vendor-rate-card-upload.tsx` | Vendor-specific upload |
| `_components/vendor-rate-card-upload-improved.tsx` | Improved vendor upload |
| `_components/vendor-rate-card-upload-async.tsx` | Async vendor upload |

## Path 3: LSP Direct Upload

When an LSP uploads a rate card for their customers:

1. LSP navigates to Rate Cards in their account
2. Uses `vendor-rate-card-upload.tsx` or `vendor-rate-card-upload-improved.tsx`
3. Selects which customer(s) to assign the rate card to
4. Upload follows the same CSV pipeline but also:
   - Sets `vendor_account_id` to the LSP's account
   - Creates `rate_card_customer_assignments` for each selected customer
   - Can optionally submit directly for approval

Server actions: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`

### Customer Assignment

After upload, LSPs assign rate cards to customers via `assign-customers-dialog.tsx`:
- Shows list of customers with active vendor relationships
- Multi-select for batch assignment
- Optional markup configuration via `assign-customers-with-markup-dialog.tsx`
- Creates records in `rate_card_customer_assignments`

Server action: `assignRateCardsToCustomersAction` in the vendor actions file.

## Path 4: Partner Rate Cards

Partners (subcontractors to LSPs) have a separate upload path:

- **Page**: `apps/web/app/home/[account]/partners/rate-cards/page.tsx`
- **New upload**: `apps/web/app/home/[account]/partners/rate-cards/new/page.tsx`
- **Upload actions**: `apps/web/app/home/[account]/partners/rate-cards/_lib/server/partner-upload-actions.ts`
- **Aggregation**: `apps/web/app/home/[account]/partners/rate-cards/_lib/server/get-aggregated-rate-cards.ts`

Partner rate cards:
- Are uploaded by subcontractors to their LSP partner
- Go through a similar approval workflow
- Can be aggregated for the LSP's view
- Use `partner-rate-card-stats.tsx` for dashboard statistics

## Validation During Upload

File: `apps/web/app/home/[account]/rate-cards/_lib/rate-card-validation.ts`

Before saving, the system validates:
- Required fields are present (name, effective dates, at least one lane pair)
- Location codes are valid UN/LOCODEs
- Charge amounts are positive numbers
- Effective dates are logical (from <= to)
- Currency codes are valid
- No duplicate lane pairs (same origin/destination/container/transport)

Validation errors surface via `validation-error-summary.tsx` and `validation-warnings-alert.tsx`.

## Post-Creation Workflow

After a rate card is created in `draft` status:

1. **Edit** -- user can modify lane pairs and charges freely
2. **Preview** -- `rate-card-preview.tsx` shows a read-only view
3. **Submit for approval** -- triggers the approval workflow (see `06-approval-and-assignment.md`)
4. **Export** -- `rate-card-export-button.tsx` and `rate-card-bulk-export-button.tsx` export to Excel
5. **Version** -- if the rate card is already approved, create a new version instead of editing directly

## Key Test Files

- `_lib/__tests__/rate-card-id-generator.test.ts` -- ID generation
- `_lib/__tests__/rate-card-validation.test.ts` -- Upload validation
- `_lib/__tests__/rate-card-currency-parsing.test.ts` -- Currency handling
- `_lib/__tests__/rate-card-uom-parsing.test.ts` -- Unit of measurement parsing
- `_lib/__tests__/rate-card-charge-uniqueness.test.ts` -- Duplicate charge detection
- `_lib/__tests__/rate-card-upload-exchange-rates.test.ts` -- Exchange rate handling
- `_lib/__tests__/rate-card-approval-trigger.test.ts` -- Approval triggers
