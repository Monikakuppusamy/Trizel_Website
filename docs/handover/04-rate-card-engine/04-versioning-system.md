# Versioning System

## Why Versions Exist

Rate cards change over time as pricing is renegotiated between LSPs and shippers. The versioning system:

- **Preserves history** -- old versions remain for audit, comparison, and historical validation
- **Allows updates without breaking existing validations** -- invoices validated against V1 keep their results even after V2 is created
- **Tracks what changed and when** -- `version_reason` and `version_notes` document the rationale
- **Supports draft-before-publish** -- new versions start as `draft` and must be approved before becoming active

## Data Model for Versioning

### Rate Card Version Fields

| Column | Type | Purpose |
|--------|------|---------|
| `version_number` | integer | Sequential version counter (starts at 1) |
| `parent_rate_card_id` | uuid | Self-referential FK to the original rate card |
| `is_latest_version` | boolean | Whether this is the current/active version |
| `version_reason` | text | Why the version was created |
| `version_notes` | text | Additional notes about changes |

### Version Chain Structure

```mermaid
graph TD
    V1[Rate Card V1<br/>parent_rate_card_id: NULL<br/>is_latest_version: false<br/>approval_status: approved]
    V2[Rate Card V2<br/>parent_rate_card_id: V1.id<br/>is_latest_version: false<br/>approval_status: approved]
    V3[Rate Card V3<br/>parent_rate_card_id: V1.id<br/>is_latest_version: true<br/>approval_status: draft]
    
    V1 -->|parent| V2
    V1 -->|parent| V3
```

Note: `parent_rate_card_id` always points to the **original** rate card (V1), not the immediately previous version. This makes it easy to query all versions with a single `WHERE parent_rate_card_id = ?` clause.

## Rate Card ID Format with Versions

When a version is created, the human-readable `rate_card_id` gets a version suffix:

```
Original:  LSP-MAERSK-20250113-001
Version 2: LSP-MAERSK-20250113-001-V2
Version 3: LSP-MAERSK-20250113-001-V3
```

The display name also gets a version label:
```
Original:  "MAERSK Sea Freight Q1 2025"
Version 2: "MAERSK Sea Freight Q1 2025 (Version 2)"
```

## Version Creation Flow

```mermaid
sequenceDiagram
    participant User
    participant UI as Version Dialog
    participant Action as Server Action
    participant DB as Database
    
    User->>UI: Click "Create New Version"
    UI->>Action: createRateCardVersionAction
    Action->>DB: Get original rate card + lane pairs + charges
    Action->>DB: Get highest version_number in chain
    Action->>DB: INSERT new rate card (version_number + 1)
    Action->>DB: SET is_latest_version = false on original
    Action->>DB: COPY all lane_pairs to new rate card
    Action->>DB: COPY all charges to new lane pairs
    Action->>DB: COPY summaries
    DB-->>Action: New rate card ID
    Action-->>UI: Success with new version ID
    UI-->>User: Redirect to new version editor
```

### Database Function: `create_rate_card_version()`

**File**: `apps/web/supabase/migrations/20250728231418_fix_rate_card_version_charge_columns.sql`

This SECURITY DEFINER function:

1. Validates the user has `rate_cards.manage` permission on the account or vendor account
2. Calculates `new_version = current_version + 1`
3. Creates a complete copy of the rate card with:
   - New UUID
   - `rate_card_id` appended with `-V{n}`
   - `rate_card_name` appended with `(Version {n})`
   - `version_number = new_version`
   - `parent_rate_card_id = COALESCE(original.parent_rate_card_id, original.id)`
   - `is_latest_version = true`
   - `is_active = false` (starts inactive)
   - `approval_status = 'draft'` (must be re-approved)
   - Reset `approval_metadata`
4. Sets `is_latest_version = false` on the source rate card
5. Copies all lane pairs with all fields including `lane_valid_from`, `lane_valid_to`, `lane_type`
6. Copies all charges for each copied lane pair
7. Returns the new rate card's ID and version number as JSONB

### Server-Side Actions

**File**: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-versioning-actions.ts`

Two key actions:

**`checkVersioningRequiredAction`**: Checks whether a rate card needs versioning before edits:
- Returns `requiresVersioning: true` if the rate card is `approved` AND has customer assignments
- This prevents accidental modification of approved, in-use rate cards

**`createRateCardVersionAction`**: Triggers the version creation:
- Fetches the original with all lane pairs and charges
- Gets the current highest version number
- Optionally applies changes to all assigned rate cards (`applyToAssignments`)

### UI Components

| Component | File | Purpose |
|-----------|------|---------|
| Version dialog | `_components/create-version-dialog.tsx` | Simple version creation |
| Enhanced dialog | `_components/enhanced-version-dialog.tsx` | Version with notes and options |
| Smart button | `_components/smart-version-button.tsx` | Shows version or edit based on status |
| Version history | `_components/rate-card-version-history.tsx` | Shows all versions in a timeline |
| Apply to assigned | `_components/apply-changes-to-assigned-dialog.tsx` | Propagate changes to assigned cards |

## Lane Pair Temporal Validity

Lane pairs have two levels of dating:

### Rate Card Level Dates

| Field | Purpose |
|-------|---------|
| `rate_cards.effective_from` | When the entire rate card becomes valid |
| `rate_cards.effective_to` | When the entire rate card expires |

### Lane Pair Level Dates

| Field | Purpose |
|-------|---------|
| `rate_card_lane_pairs.effective_from` | When this specific lane's pricing starts |
| `rate_card_lane_pairs.effective_to` | When this specific lane's pricing ends |
| `rate_card_lane_pairs.lane_valid_from` | Validity window start (for precedence selection) |
| `rate_card_lane_pairs.lane_valid_to` | Validity window end (for precedence selection) |

The distinction between `effective_from/to` and `lane_valid_from/to` allows:
- `effective_from/to` -- when the lane pair was active in the system
- `lane_valid_from/to` -- the contractual validity period used by the lane precedence algorithm

### How Lane-Level Versioning Works

When rates change for a specific lane within an otherwise unchanged rate card:

1. The old lane pair gets `effective_to` set to the change date
2. A new lane pair is created with `effective_from` set to the new start date
3. The new lane pair gets updated charges
4. Both lane pairs coexist in the same rate card, each valid for their respective date ranges

This allows the validation engine to match invoices to the correct rates based on the shipment date.

## Version vs. Edit Decision

```mermaid
flowchart TD
    A[User wants to modify rate card] --> B{Approval status?}
    B -- draft --> C[Edit directly]
    B -- approved --> D{Has customer assignments?}
    D -- No --> E[Edit directly<br/>reset to draft]
    D -- Yes --> F[Must create new version]
    F --> G[New version as draft]
    G --> H[Edit new version]
    H --> I[Submit for approval]
    I --> J[On approval: becomes active<br/>old version: is_latest_version = false]
```

The `smart-version-button.tsx` component encapsulates this logic, showing either an "Edit" button or a "Create New Version" button based on the rate card's current state.

## Querying Versions

### Get all versions of a rate card

```sql
SELECT * FROM rate_cards
WHERE id = :original_id 
   OR parent_rate_card_id = :original_id
ORDER BY version_number ASC;
```

### Get the latest version

```sql
SELECT * FROM rate_cards
WHERE (id = :original_id OR parent_rate_card_id = :original_id)
  AND is_latest_version = true;
```

### Get the version valid at a specific date

```sql
SELECT * FROM rate_cards
WHERE (id = :original_id OR parent_rate_card_id = :original_id)
  AND approval_status = 'approved'
  AND effective_from <= :target_date
  AND (effective_to IS NULL OR effective_to >= :target_date)
ORDER BY version_number DESC
LIMIT 1;
```

## Impact on Validation

The validation engine uses only **approved, active** rate cards. When a new version is approved:

1. The new version becomes active (`is_active = true`, `is_latest_version = true`)
2. The old version is marked as not latest (`is_latest_version = false`) but remains `approved`
3. New invoice validations use the latest approved version
4. Historical validations retain their references to the version they were validated against (via `matched_rate_card_id` in `line_item_validations`)

This ensures full audit traceability -- you can always see exactly which rate card version an invoice was validated against.
