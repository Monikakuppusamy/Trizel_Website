# Task Breakdown: Location-Based Charge Templates

## Overview
Total Tasks: 7 Task Groups with approximately 35-40 sub-tasks

This feature replaces the current single-charge template system with a new location-based charge template system that allows LSPs to create templates based on location combinations (Origin, POL, POD, Destination) with multiple charges per template, enabling automatic charge population when creating rate cards.

---

## Task List

### Phase 1: Database Layer

#### Task Group 1: Database Schema Migration
**Dependencies:** None

- [ ] 1.0 Complete database schema migration
  - [ ] 1.1 Write 4-6 focused tests for new schema structure
    - Test template creation with location combinations
    - Test unique constraint on location + transport_mode + container_type
    - Test template charges association with parent template
    - Test rate_card_charges template linking fields
    - Test template matching scoring function
  - [ ] 1.2 Create migration file to drop existing tables
    - Ask user to run: `pnpm --filter web supabase migration new drop_old_charge_templates`
    - Drop `charge_template_changes` table (trigger and logging table)
    - Drop `charge_templates_with_usage` view
    - Drop `charge_templates` table
    - Drop associated triggers and functions
    - **File:** `/apps/web/supabase/migrations/[timestamp]_drop_old_charge_templates.sql`
  - [ ] 1.3 Create migration for new charge_templates table
    - Ask user to run: `pnpm --filter web supabase migration new create_location_charge_templates`
    - Fields: id, lsp_account_id, name, transport_mode, container_type_id, container_size_id
    - Location fields: origin_location_code, pol_code, pod_code, destination_location_code
    - Constraint: At least one location must be specified
    - Unique constraint: (lsp_account_id, origin_location_code, pol_code, pod_code, destination_location_code, transport_mode, container_type_id)
    - Audit fields: created_at, updated_at, created_by, updated_by, is_active
    - **File:** `/apps/web/supabase/migrations/[timestamp]_create_location_charge_templates.sql`
  - [ ] 1.4 Create migration for charge_template_charges table
    - Ask user to run: `pnpm --filter web supabase migration new create_template_charges`
    - Fields: id, template_id (FK), charge_code_id (FK to charge_codes), uom, currency, amount, description, sort_order
    - Audit fields: created_at, updated_at
    - **File:** `/apps/web/supabase/migrations/[timestamp]_create_template_charges.sql`
  - [ ] 1.5 Update rate_card_charges table for template linking
    - Add/verify columns: charge_template_id, is_template_linked (default false), template_snapshot (JSONB), original_template_id
    - Note: Some columns may already exist from previous migration - use IF NOT EXISTS
    - **File:** Same migration as 1.4 or separate if needed
  - [ ] 1.6 Create RLS policies for new tables
    - View policy: Users can view templates for their LSP account using `public.has_role_on_account(lsp_account_id)`
    - Manage policy: Users with `rate_cards.manage` permission can CRUD templates
    - Template charges inherit parent template RLS through FK relationship
  - [ ] 1.7 Create template matching function
    - Function: `get_matching_charge_template(p_lsp_account_id, p_origin, p_pol, p_pod, p_destination, p_transport_mode, p_container_type_id)`
    - Scoring: Origin=1, POL=1, POD=1, Destination=1 (higher = more specific)
    - Returns: Most specific matching template (highest score) or NULL
  - [ ] 1.8 Create view for templates with usage statistics
    - View: `charge_templates_with_usage`
    - Includes: template fields, charge count, usage count, linked vs overridden counts
  - [ ] 1.9 Apply migrations and generate types
    - Ask user to run: `pnpm --filter web supabase db push`
    - Ask user to run: `pnpm supabase:web:typegen`
  - [ ] 1.10 Ensure database layer tests pass
    - Run ONLY the tests written in 1.1
    - Verify migrations run successfully
    - Verify types are generated correctly

**Acceptance Criteria:**
- Old charge_templates and related tables are dropped
- New charge_templates table supports location-based matching
- charge_template_charges table supports multiple charges per template
- rate_card_charges has template linking fields
- RLS policies enforce proper access control
- Template matching function returns correct results
- Generated TypeScript types are available

**Files to Create/Modify:**
- `/apps/web/supabase/migrations/[timestamp]_drop_old_charge_templates.sql`
- `/apps/web/supabase/migrations/[timestamp]_create_location_charge_templates.sql`
- `/apps/web/supabase/migrations/[timestamp]_create_template_charges.sql`

---

### Phase 2: Server Actions & API Layer

#### Task Group 2: Server Actions for Template CRUD
**Dependencies:** Task Group 1

- [ ] 2.0 Complete server actions layer
  - [ ] 2.1 Write 4-6 focused tests for template CRUD operations
    - Test createChargeTemplateAction with location combinations
    - Test updateChargeTemplateAction
    - Test deleteChargeTemplateAction (verify usage check)
    - Test addTemplateChargeAction / removeTemplateChargeAction
    - Test reorderTemplateChargesAction
  - [ ] 2.2 Define Zod schemas for template operations
    - CreateChargeTemplateSchema (name, locations, transport_mode, container_type_id)
    - UpdateChargeTemplateSchema (extend Create with id)
    - TemplateChargeSchema (charge_code_id, uom, currency, amount, description, sort_order)
    - DeleteChargeTemplateSchema (id, accountId)
    - **File:** `/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-schemas.ts`
  - [ ] 2.3 Implement createChargeTemplateAction
    - Validate at least one location is provided
    - Check unique constraint before insert
    - Support adding initial charges in same transaction
    - Return created template with charges
    - Follow existing `enhanceAction` pattern
    - **File:** `/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-actions.ts`
  - [ ] 2.4 Implement updateChargeTemplateAction
    - Support updating template metadata
    - Support updating charges (add/remove/update)
    - Maintain sort_order for charge reordering
    - **File:** Same as 2.3
  - [ ] 2.5 Implement deleteChargeTemplateAction
    - Check if template is in use (has linked rate_card_charges)
    - If in use, prevent deletion with clear error message
    - Cascade delete template_charges when template is deleted
    - **File:** Same as 2.3
  - [ ] 2.6 Implement charge management actions
    - addTemplateChargeAction: Add single charge to template
    - removeTemplateChargeAction: Remove charge by ID
    - reorderTemplateChargesAction: Bulk update sort_order values
    - **File:** Same as 2.3
  - [ ] 2.7 Ensure server actions tests pass
    - Run ONLY the tests written in 2.1
    - Verify all CRUD operations work correctly

**Acceptance Criteria:**
- All template CRUD actions implemented with proper validation
- Location validation enforces at least one location
- Unique constraint violations handled gracefully
- Charge management supports add/remove/reorder
- Actions follow existing enhanceAction patterns
- Proper permission checks using has_permission RPC

**Files to Create/Modify:**
- `/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-schemas.ts` (new)
- `/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-actions.ts` (rewrite)

---

#### Task Group 3: API Routes & Template Matching
**Dependencies:** Task Group 1

- [ ] 3.0 Complete API routes layer
  - [ ] 3.1 Write 3-5 focused tests for API routes
    - Test GET /api/charge-templates returns templates with charges
    - Test GET /api/charge-templates/match returns matching template
    - Test template matching scoring (more locations = higher priority)
  - [ ] 3.2 Update existing GET /api/charge-templates endpoint
    - Fetch templates with nested charges
    - Include usage statistics from view
    - Filter by account_id
    - **File:** `/apps/web/app/api/charge-templates/route.ts`
  - [ ] 3.3 Create GET /api/charge-templates/match endpoint
    - Accept query params: origin, pol, pod, destination, transport_mode, container_type_id
    - Call database matching function
    - Return matched template with all charges
    - Return null if no match found
    - **File:** `/apps/web/app/api/charge-templates/match/route.ts`
  - [ ] 3.4 Create template matching service
    - Service function: findMatchingTemplate(params)
    - Calculate specificity score
    - Handle ties (return first by created_at)
    - Cache results for performance (optional)
    - **File:** `/apps/web/app/home/[account]/charge-templates/_lib/server/template-matching.service.ts`
  - [ ] 3.5 Ensure API routes tests pass
    - Run ONLY the tests written in 3.1
    - Verify matching algorithm returns correct results

**Acceptance Criteria:**
- GET endpoint returns templates with nested charges
- Match endpoint returns most specific matching template
- Specificity scoring: Origin=1, POL=1, POD=1, Destination=1
- Higher score wins; ties broken by creation date
- Container-specific templates prioritized over generic

**Files to Create/Modify:**
- `/apps/web/app/api/charge-templates/route.ts` (modify)
- `/apps/web/app/api/charge-templates/match/route.ts` (new)
- `/apps/web/app/home/[account]/charge-templates/_lib/server/template-matching.service.ts` (new)

---

### Phase 3: UI Components

#### Task Group 4: Template Management UI
**Dependencies:** Task Groups 2, 3

- [ ] 4.0 Complete template management UI
  - [ ] 4.1 Write 4-6 focused tests for UI components
    - Test CreateChargeTemplateDialog form submission
    - Test location selector interactions
    - Test charges grid add/remove/reorder
    - Test ChargeTemplatesList displays templates correctly
    - Test template deletion with usage warning
  - [ ] 4.2 Create LocationCombinationSelector component
    - Four LocationSearchSelect fields: Origin, POL, POD, Destination
    - Reuse existing LocationSearchSelect component from rate-cards
    - Validation: At least one location required
    - Visual indication of which locations are filled
    - **File:** `/apps/web/app/home/[account]/charge-templates/_components/location-combination-selector.tsx`
  - [ ] 4.3 Rewrite CreateChargeTemplateDialog
    - Replace single charge form with multi-charge support
    - Add LocationCombinationSelector
    - Keep transport mode and container type selectors
    - Add charges grid for multiple charges
    - Support drag-and-drop charge reordering
    - **File:** `/apps/web/app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx`
  - [ ] 4.4 Create TemplateChargesEditor component
    - Grid-based editor for template charges
    - Support add/edit/remove charges
    - Drag-and-drop reordering with @dnd-kit
    - Sort ascending/descending options
    - Reuse patterns from ChargesGridEditor
    - **File:** `/apps/web/app/home/[account]/charge-templates/_components/template-charges-editor.tsx`
  - [ ] 4.5 Update ChargeTemplatesList component
    - Display location combination (Origin -> POL -> POD -> Destination)
    - Show charge count per template
    - Show usage statistics (linked/overridden counts)
    - Update table columns for new data structure
    - **File:** `/apps/web/app/home/[account]/charge-templates/_components/charge-templates-list.tsx`
  - [ ] 4.6 Update EditChargeTemplateDialog
    - Support editing location combinations
    - Support editing multiple charges
    - Maintain existing edit patterns
    - **File:** `/apps/web/app/home/[account]/charge-templates/_components/edit-charge-template-dialog.tsx`
  - [ ] 4.7 Remove or deprecate unused components
    - Remove BulkUpdateTemplateDialog (no longer applicable)
    - Remove ApplyTemplateSheet (replaced by auto-population)
    - Update CreateChargeTemplateButton if needed
  - [ ] 4.8 Ensure UI component tests pass
    - Run ONLY the tests written in 4.1
    - Verify all form interactions work correctly

**Acceptance Criteria:**
- Template creation supports location combinations
- Multiple charges can be added per template
- Charges support drag-and-drop reordering
- Template list displays location flow visually
- Edit dialog supports full template modification
- All components follow existing UI patterns

**Files to Create/Modify:**
- `/apps/web/app/home/[account]/charge-templates/_components/location-combination-selector.tsx` (new)
- `/apps/web/app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx` (rewrite)
- `/apps/web/app/home/[account]/charge-templates/_components/template-charges-editor.tsx` (new)
- `/apps/web/app/home/[account]/charge-templates/_components/charge-templates-list.tsx` (modify)
- `/apps/web/app/home/[account]/charge-templates/_components/edit-charge-template-dialog.tsx` (rewrite)
- `/apps/web/app/home/[account]/charge-templates/_components/bulk-update-template-dialog.tsx` (delete)
- `/apps/web/app/home/[account]/charge-templates/_components/apply-template-sheet.tsx` (delete)

---

### Phase 4: Rate Card Integration

#### Task Group 5: Auto-Population in Rate Card Creation
**Dependencies:** Task Groups 3, 4

- [ ] 5.0 Complete rate card integration
  - [ ] 5.1 Write 4-6 focused tests for rate card integration
    - Test auto-population when locations are selected
    - Test template charges appear with visual indicator
    - Test is_template_linked flag set correctly
    - Test template_snapshot saved correctly
    - Test link breaks when charge is modified
  - [ ] 5.2 Create useTemplateMatching hook
    - React Query hook for template matching
    - Auto-fetch when location values change
    - Debounce location changes (300ms)
    - Return matched template or null
    - **File:** `/apps/web/app/home/[account]/rate-cards/_lib/hooks/use-template-matching.ts`
  - [ ] 5.3 Update rate card creation form/page
    - Integrate useTemplateMatching hook
    - When template matches, populate charges grid
    - Clear existing template charges when locations change
    - Set is_template_linked=true for populated charges
    - Store original_template_id reference
    - **File:** `/apps/web/app/home/[account]/rate-cards/_components/` (identify specific file)
  - [ ] 5.4 Update ChargesGridEditor for template linking
    - Add visual indicator for template-linked charges (light blue background)
    - Show "Template" badge on linked charges
    - On charge modification: set is_template_linked=false
    - Keep original_template_id for audit
    - Color indicator disappears after modification
    - **File:** `/apps/web/app/home/[account]/rate-cards/_components/charges-grid-editor.tsx`
  - [ ] 5.5 Update rate card save action
    - Preserve is_template_linked status
    - Save template_snapshot with original template values
    - Store original_template_id for audit
    - **File:** `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` or similar
  - [ ] 5.6 Ensure rate card integration tests pass
    - Run ONLY the tests written in 5.1
    - Verify auto-population works end-to-end

**Acceptance Criteria:**
- Charges auto-populate when locations match a template
- Template-sourced charges visually distinguished (light blue background)
- is_template_linked correctly set and preserved
- Link breaks when user modifies a charge
- template_snapshot captures original values
- original_template_id maintained for audit

**Files to Create/Modify:**
- `/apps/web/app/home/[account]/rate-cards/_lib/hooks/use-template-matching.ts` (new)
- `/apps/web/app/home/[account]/rate-cards/_components/charges-grid-editor.tsx` (modify)
- `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` (modify)
- Rate card creation form component (identify and modify)

---

### Phase 5: CSV Upload Integration

#### Task Group 6: CSV Upload Template Matching
**Dependencies:** Task Groups 3, 5

- [ ] 6.0 Complete CSV upload integration
  - [ ] 6.1 Write 3-5 focused tests for CSV template matching
    - Test template matching occurs after CSV parsing
    - Test preview shows matched templates per lane pair
    - Test charges are applied on confirmation
    - Test user can skip template application
  - [ ] 6.2 Update CSV parsing to extract location data
    - Ensure origin, POL, POD, destination extracted correctly
    - Pass location data to template matching
    - **File:** `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
  - [ ] 6.3 Add template matching to upload preview step
    - After CSV parsing, match templates for each lane pair
    - Return matches alongside parsed data
    - **File:** `/apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts` or related
  - [ ] 6.4 Create UploadTemplatePreview component
    - Display which templates matched each lane pair
    - Show template name and charge count
    - Checkbox to apply/skip template for each lane
    - "Apply All" / "Skip All" options
    - **File:** `/apps/web/app/home/[account]/rate-cards/_components/upload-template-preview.tsx`
  - [ ] 6.5 Update upload confirmation to apply templates
    - For each lane pair with confirmed template:
      - Add template charges to lane pair
      - Set is_template_linked=true
      - Save template_snapshot
    - Skip template application if user deselected
    - **File:** Related upload server action file
  - [ ] 6.6 Ensure CSV upload integration tests pass
    - Run ONLY the tests written in 6.1
    - Verify template matching and application works

**Acceptance Criteria:**
- CSV upload matches templates based on lane pair locations
- Preview step shows which templates matched
- User can confirm or skip template application per lane
- Applied templates set proper linking fields
- Upload works correctly without templates (no regression)

**Files to Create/Modify:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` (modify)
- `/apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts` (modify)
- `/apps/web/app/home/[account]/rate-cards/_components/upload-template-preview.tsx` (new)
- Related upload UI components

---

### Phase 6: Testing & Quality Assurance

#### Task Group 7: Test Review & Gap Analysis
**Dependencies:** Task Groups 1-6

- [ ] 7.0 Review existing tests and fill critical gaps only
  - [ ] 7.1 Review tests from Task Groups 1-6
    - Review the 4-6 tests written by database engineer (Task 1.1)
    - Review the 4-6 tests written by server actions (Task 2.1)
    - Review the 3-5 tests written by API engineer (Task 3.1)
    - Review the 4-6 tests written by UI designer (Task 4.1)
    - Review the 4-6 tests written for rate card integration (Task 5.1)
    - Review the 3-5 tests written for CSV upload (Task 6.1)
    - Total existing tests: approximately 22-34 tests
  - [ ] 7.2 Analyze test coverage gaps for this feature only
    - Identify critical user workflows that lack test coverage
    - Focus ONLY on gaps related to location-based charge templates
    - Do NOT assess entire application test coverage
    - Prioritize end-to-end workflows over unit test gaps
  - [ ] 7.3 Write up to 10 additional strategic tests maximum
    - Focus on integration points between components
    - Test complete workflow: create template -> match -> auto-populate -> save
    - Test edge cases: no matching template, multiple matches
    - Do NOT write comprehensive coverage for all scenarios
    - Skip edge cases, performance tests unless business-critical
  - [ ] 7.4 Run feature-specific tests only
    - Run ONLY tests related to location-based charge templates
    - Expected total: approximately 32-44 tests maximum
    - Do NOT run the entire application test suite
    - Verify critical workflows pass

**Acceptance Criteria:**
- All feature-specific tests pass (approximately 32-44 tests total)
- Critical user workflows for this feature are covered
- No more than 10 additional tests added when filling gaps
- Testing focused exclusively on this spec's feature requirements

---

## Execution Order

### Recommended implementation sequence:

```
Phase 1: Database Layer
  |-- Task Group 1: Database Schema Migration

Phase 2: Server Actions & API Layer (can be parallelized)
  |-- Task Group 2: Server Actions for Template CRUD
  |-- Task Group 3: API Routes & Template Matching

Phase 3: UI Components
  |-- Task Group 4: Template Management UI

Phase 4: Rate Card Integration
  |-- Task Group 5: Auto-Population in Rate Card Creation

Phase 5: CSV Upload Integration
  |-- Task Group 6: CSV Upload Template Matching

Phase 6: Testing & Quality Assurance
  |-- Task Group 7: Test Review & Gap Analysis
```

### Dependency Graph:
```
Task Group 1 (Database)
    |
    +---> Task Group 2 (Server Actions)
    |         |
    +---> Task Group 3 (API Routes)
              |
              +---> Task Group 4 (UI Components)
                        |
                        +---> Task Group 5 (Rate Card Integration)
                                  |
                                  +---> Task Group 6 (CSV Upload)
                                            |
                                            +---> Task Group 7 (Testing)
```

---

## Technical Notes

### Database Schema Reference

**New charge_templates table structure:**
```sql
CREATE TABLE public.charge_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,

  -- Location selectors (at least one required)
  origin_location_code TEXT,
  pol_code TEXT,
  pod_code TEXT,
  destination_location_code TEXT,

  -- Transport and container
  transport_mode public.transport_mode NOT NULL,
  container_type_id UUID REFERENCES public.container_types(id),
  container_size_id UUID REFERENCES public.container_sizes(id),

  -- Metadata
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),

  -- Constraints
  CONSTRAINT at_least_one_location CHECK (
    origin_location_code IS NOT NULL OR
    pol_code IS NOT NULL OR
    pod_code IS NOT NULL OR
    destination_location_code IS NOT NULL
  ),
  CONSTRAINT unique_location_combo UNIQUE (
    lsp_account_id,
    COALESCE(origin_location_code, ''),
    COALESCE(pol_code, ''),
    COALESCE(pod_code, ''),
    COALESCE(destination_location_code, ''),
    transport_mode,
    container_type_id
  )
);
```

**New charge_template_charges table structure:**
```sql
CREATE TABLE public.charge_template_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  charge_code_id UUID REFERENCES public.charge_codes(id),
  uom TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0),
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Existing Components to Leverage

| Component | Location | Usage |
|-----------|----------|-------|
| LocationSearchSelect | `/apps/web/app/home/[account]/rate-cards/_components/location-search-select.tsx` | Origin, POL, POD, Destination fields |
| ChargesGridEditor | `/apps/web/app/home/[account]/rate-cards/_components/charges-grid-editor.tsx` | Pattern for charges grid |
| ChargeCodeSelect | `/apps/web/app/home/[account]/rate-cards/_components/charge-code-select.tsx` | Charge code selection |
| enhanceAction | `/packages/next/src/actions/index.ts` | Server action wrapper |
| useTransportModes | `/apps/web/lib/hooks/use-transport-modes.ts` | Transport mode data |
| useChargeCodes | `/apps/web/lib/hooks/use-charge-codes.ts` | Charge code data |

### Visual Styling Reference

Template-linked charges should use:
- Background color: `bg-blue-50` or `bg-sky-50`
- Badge: "Template" with `bg-blue-100 text-blue-700`
- Border: Optional subtle border `border-blue-200`

When charge is modified (link broken):
- Remove template styling
- Apply default styling
- Badge disappears

---

## Post-Implementation Bug Fixes

### Bug Fix 1: Wrong Account ID for Template Lookup (2025-11-29)

**Issue:** Template matching during rate card upload was not finding matching templates even when templates existed.

**Root Cause:** The `createRateCardsInDatabase` function in `rate-card-upload.ts` was passing `shipperAccountId` to the template matching service instead of `vendorAccountId`. Since charge templates belong to the LSP (vendor) account, searching by shipper account ID would never find any templates.

**Fix:** Changed the template matching call to use `vendorAccountId`:

```typescript
// Before (incorrect)
const templateMatch = await templateMatchingService.findMatchingTemplate({
  lspAccountId: shipperAccountId,  // ❌ Wrong - shipper doesn't own templates
  ...
});

// After (correct)
const templateMatch = await templateMatchingService.findMatchingTemplate({
  lspAccountId: vendorAccountId,  // ✅ Correct - templates belong to the vendor/LSP
  ...
});
```

**Files Modified:**
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` (lines 1911-1931)

---

### Bug Fix 2: Missing containerSizeId Parameter (2025-11-29)

**Issue:** Template matching was returning no results even when templates with matching locations existed. Templates with a specific `container_size_id` were never matching.

**Root Cause:** The `TemplateMatchParams` interface and `findMatchingTemplate` function were not including the `containerSizeId` parameter. The database function `get_matching_charge_template` expects 8 parameters including `p_container_size_id`, but only 7 were being passed. When a template specifies a `container_size_id`, the SQL condition `(ct.container_size_id IS NULL OR ct.container_size_id = p_container_size_id)` would evaluate to FALSE since `NULL != UUID`.

**Fix:** Added `containerSizeId` to the template matching interface and RPC call:

```typescript
// 1. Updated TemplateMatchParams interface
export interface TemplateMatchParams {
  lspAccountId: string;
  origin?: string | null;
  pol?: string | null;
  pod?: string | null;
  destination?: string | null;
  transportMode?: Database['public']['Enums']['transport_mode'] | null;
  containerTypeId?: string | null;
  containerSizeId?: string | null;  // ✅ Added
}

// 2. Updated RPC call to pass container_size_id
const { data: matchResult, error: matchError } = await this.client
  .rpc('get_matching_charge_template', {
    p_lsp_account_id: lspAccountId,
    p_origin: origin ?? undefined,
    p_pol: pol ?? undefined,
    p_pod: pod ?? undefined,
    p_destination: destination ?? undefined,
    p_transport_mode: transportMode ?? undefined,
    p_container_type_id: containerTypeId ?? undefined,
    p_container_size_id: containerSizeId ?? undefined,  // ✅ Added
  });

// 3. Updated rate-card-upload.ts to pass containerSizeId
const templateMatch = await templateMatchingService.findMatchingTemplate({
  lspAccountId: vendorAccountId,
  origin: lanePair.originLocation || null,
  pol: lanePair.originPort || null,
  pod: lanePair.destinationPort || null,
  destination: lanePair.destinationLocation || null,
  transportMode: transportModeForMatching,
  containerTypeId: containerTypeId || null,
  containerSizeId: containerSizeId || null,  // ✅ Added
});
```

**Files Modified:**
- `/apps/web/app/home/[account]/charge-templates/_lib/server/template-matching.service.ts` (lines 4-13, 66, 74-84)
- `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` (lines 1911-1931)
