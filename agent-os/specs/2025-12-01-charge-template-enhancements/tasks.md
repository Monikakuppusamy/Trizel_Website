# Task Breakdown: Charge Template Enhancements - Phase 2

## Overview
Total Tasks: 9 Task Groups (including Testing)

This phase enhances the location-based charge template system with:
- Multi-select support for transport modes, container types, and sizes
- Country-specific tax configuration at the charge level
- Specificity scoring with inheritance validation
- Template versioning and rate card impact tracking

---

## Task List

### Phase 1: Database Layer - Tax System

#### Task Group 1: Tax Configuration Tables
**Dependencies:** None

- [ ] 1.0 Complete tax configuration schema
  - [ ] 1.1 Write 3-4 focused tests for tax tables
    - Test tax_jurisdictions CRUD operations
    - Test tax_types unique constraint (jurisdiction_id, code)
    - Test account_tax_rates RLS (only account members can view/edit)
    - Test charge_template_charge_taxes inherits parent template RLS
  - [ ] 1.2 Create migration for tax_jurisdictions table
    - Ask user to run: `pnpm --filter web supabase migration new create_tax_jurisdictions`
    - Fields: id (UUID), code (VARCHAR 10, UNIQUE), name (VARCHAR 100), is_active (BOOLEAN DEFAULT true), created_at, updated_at
    - Enable RLS
    - RLS Policy "tax_jurisdictions_read": `FOR SELECT TO authenticated USING (true)` (all authenticated can read)
    - RLS Policy "tax_jurisdictions_manage": `FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin())`
    - **Note:** Initial jurisdiction data goes in seed.sql, NOT in migration
  - [ ] 1.3 Create migration for tax_types table
    - Ask user to run: `pnpm --filter web supabase migration new create_tax_types`
    - Fields: id, jurisdiction_id (FK), code (VARCHAR 20), name (VARCHAR 100), description (TEXT), default_rate (DECIMAL 5,2), is_active, created_at, updated_at
    - Unique constraint: (jurisdiction_id, code)
    - Enable RLS
    - RLS Policy "tax_types_read": `FOR SELECT TO authenticated USING (true)`
    - RLS Policy "tax_types_manage": `FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin())`
    - **Note:** Initial tax type data goes in seed.sql, NOT in migration
  - [ ] 1.4 Create migration for account_tax_rates table
    - Ask user to run: `pnpm --filter web supabase migration new create_account_tax_rates`
    - Fields: id, account_id (FK to accounts), tax_type_id (FK to tax_types), rate (DECIMAL 5,2 NOT NULL), effective_from (DATE), effective_to (DATE), is_active, created_at, updated_at, created_by, updated_by
    - Unique constraint: (account_id, tax_type_id, effective_from)
    - Enable RLS
    - RLS Policy "account_tax_rates_read":
      ```sql
      FOR SELECT TO authenticated USING (
        public.has_role_on_account(account_id)
      )
      ```
    - RLS Policy "account_tax_rates_manage":
      ```sql
      FOR ALL TO authenticated USING (
        public.has_permission(auth.uid(), account_id, 'tax_rates.manage'::app_permissions)
      ) WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'tax_rates.manage'::app_permissions)
      )
      ```
  - [ ] 1.5 Create migration for charge_template_charge_taxes table
    - Ask user to run: `pnpm --filter web supabase migration new create_charge_template_taxes`
    - Fields: id, charge_id (FK to charge_template_charges ON DELETE CASCADE), tax_type_id (FK to tax_types), override_rate (DECIMAL 5,2 NULLABLE)
    - Unique constraint: (charge_id, tax_type_id)
    - Enable RLS
    - RLS Policy "charge_taxes_access" (inherits from parent template):
      ```sql
      FOR ALL TO authenticated USING (
        EXISTS (
          SELECT 1 FROM charge_template_charges ctc
          JOIN charge_templates ct ON ct.id = ctc.template_id
          WHERE ctc.id = charge_template_charge_taxes.charge_id
          AND public.has_role_on_account(ct.lsp_account_id)
        )
      )
      ```
  - [ ] 1.6 Add tax permissions to app_permissions enum
    - Ask user to run: `pnpm --filter web supabase migration new add_tax_rate_permissions`
    - Add enum values: `ALTER TYPE app_permissions ADD VALUE 'tax_rates.view';`
    - Add enum values: `ALTER TYPE app_permissions ADD VALUE 'tax_rates.manage';`
    - Grant to owner and admin roles:
      ```sql
      INSERT INTO role_permissions (role, permission) VALUES
        ('owner', 'tax_rates.view'),
        ('owner', 'tax_rates.manage'),
        ('admin', 'tax_rates.view'),
        ('admin', 'tax_rates.manage');
      ```
  - [ ] 1.7 Update seed.sql with initial tax data
    - Add common jurisdictions: IN, SG, US, GB, DE, AE, CN, HK, JP, KR, MY, TH, VN, ID, PH, AU, NZ
    - Add tax types per jurisdiction:
      - India: CGST, SGST, IGST, UTGST
      - Singapore: GST
      - Germany/EU: VAT
      - UAE: VAT
      - USA: (no federal, states vary)
      - Others: GST/VAT as applicable
  - [ ] 1.8 Apply migrations and generate types
    - Ask user to run: `pnpm --filter web supabase db push`
    - Ask user to run: `pnpm supabase:web:typegen`
  - [ ] 1.9 Verify tests pass
    - Run ONLY the tests written in 1.1
    - Fix any failures before proceeding

**Acceptance Criteria:**
- Tax jurisdictions and types managed by super admin (verified by RLS)
- Account-specific tax rates managed by team admins with permission
- Per-charge tax configuration inherits template RLS
- All 3-4 tests pass

---

### Phase 2: Database Layer - Multi-Select Support

#### Task Group 2: Junction Tables for Multi-Select
**Dependencies:** None (can run parallel with Task Group 1)

- [ ] 2.0 Complete multi-select schema migration
  - [ ] 2.1 Write 3-4 focused tests for junction tables
    - Test junction table insert/delete cascades with template
    - Test empty junction = wildcard matching in get_matching_charge_template
    - Test non-empty junction = value must be IN list
    - Test data migration from single columns to junction tables
  - [ ] 2.2 Create migration for charge_template_transport_modes junction table
    - Ask user to run: `pnpm --filter web supabase migration new create_template_transport_modes_junction`
    - Fields: id (UUID), template_id (FK ON DELETE CASCADE), transport_mode (transport_mode enum NOT NULL)
    - Unique constraint: (template_id, transport_mode)
    - Index: CREATE INDEX idx_template_transport_modes_template ON charge_template_transport_modes(template_id)
    - Enable RLS
    - RLS Policy (inherits from parent template):
      ```sql
      FOR ALL TO authenticated USING (
        EXISTS (
          SELECT 1 FROM charge_templates ct
          WHERE ct.id = charge_template_transport_modes.template_id
          AND public.has_role_on_account(ct.lsp_account_id)
        )
      )
      ```
  - [ ] 2.3 Create migration for charge_template_container_types junction table
    - Ask user to run: `pnpm --filter web supabase migration new create_template_container_types_junction`
    - Fields: id (UUID), template_id (FK ON DELETE CASCADE), container_type_id (FK to container_types ON DELETE CASCADE)
    - Unique constraint: (template_id, container_type_id)
    - Index on template_id
    - Enable RLS with same pattern as 2.2
  - [ ] 2.4 Create migration for charge_template_container_sizes junction table
    - Ask user to run: `pnpm --filter web supabase migration new create_template_container_sizes_junction`
    - Fields: id (UUID), template_id (FK ON DELETE CASCADE), container_size_id (FK to container_sizes ON DELETE CASCADE)
    - Unique constraint: (template_id, container_size_id)
    - Index on template_id
    - Enable RLS with same pattern as 2.2
  - [ ] 2.5 Migrate existing data from single-value columns to junction tables
    - Ask user to run: `pnpm --filter web supabase migration new migrate_templates_to_junction_tables`
    - Insert existing transport_mode values:
      ```sql
      INSERT INTO charge_template_transport_modes (template_id, transport_mode)
      SELECT id, transport_mode FROM charge_templates
      WHERE transport_mode IS NOT NULL;
      ```
    - Insert existing container_type_id values
    - Insert existing container_size_id values
    - **Verification:** Add count check to ensure all non-null values migrated
  - [ ] 2.6 Update get_matching_charge_template function for junction tables
    - Modify matching logic:
      ```sql
      -- Match transport mode (empty junction = wildcard)
      AND (
        NOT EXISTS (
          SELECT 1 FROM charge_template_transport_modes
          WHERE template_id = ct.id
        )
        OR EXISTS (
          SELECT 1 FROM charge_template_transport_modes
          WHERE template_id = ct.id
          AND transport_mode = p_transport_mode
        )
      )
      -- Same pattern for container_type_id and container_size_id
      ```
    - Update specificity scoring to add +1 if junction has entries (not wildcard)
  - [ ] 2.7 Apply migrations and generate types
    - Ask user to run: `pnpm --filter web supabase db push`
    - Ask user to run: `pnpm supabase:web:typegen`
  - [ ] 2.8 Verify tests pass
    - Run ONLY the tests written in 2.1
    - Fix any failures before proceeding

**Acceptance Criteria:**
- Junction tables created for all three dimensions with proper RLS
- Existing data migrated correctly (verify counts match)
- Matching function updated to use junction tables
- Empty junction = wildcard matching works
- All 3-4 tests pass

---

### Phase 3: Database Layer - Versioning & Inheritance

#### Task Group 3: Version Tracking and Deviation Tables
**Dependencies:** Task Groups 1, 2

- [ ] 3.0 Complete versioning and inheritance schema
  - [ ] 3.1 Write 3-4 focused tests for versioning
    - Test charge_template_versions auto-increment version_number
    - Test deviation tracking stores acknowledged differences
    - Test get_parent_templates returns correct less-specific templates
    - Test compare_template_charges identifies missing/modified/added
  - [ ] 3.2 Create migration for charge_template_versions table
    - Ask user to run: `pnpm --filter web supabase migration new create_template_versions`
    - Fields: id, template_id (FK ON DELETE CASCADE), version_number (INTEGER NOT NULL), snapshot (JSONB NOT NULL), change_summary (TEXT), created_at, created_by
    - Unique constraint: (template_id, version_number)
    - Index: CREATE INDEX idx_template_versions_template ON charge_template_versions(template_id)
    - Enable RLS (inherits from parent template)
  - [ ] 3.3 Create migration for charge_template_deviations table
    - Ask user to run: `pnpm --filter web supabase migration new create_template_deviations`
    - Fields: id, template_id (FK ON DELETE CASCADE), parent_template_id (FK ON DELETE SET NULL), charge_code_id (FK), deviation_type (VARCHAR 20 CHECK IN ('EXCLUDED', 'MODIFIED', 'ADDED')), parent_charge_snapshot (JSONB), acknowledged_at (TIMESTAMPTZ NOT NULL), acknowledged_by (FK to auth.users), acknowledgment_reason (TEXT)
    - Enable RLS (inherits from template)
  - [ ] 3.4 Update rate_card_charges to reference version
    - Ask user to run: `pnpm --filter web supabase migration new add_template_version_to_charges`
    - Add column: template_version_id (FK to charge_template_versions ON DELETE SET NULL)
    - Existing charges keep NULL (pre-versioning)
  - [ ] 3.5 Create initial version for existing templates
    - Ask user to run: `pnpm --filter web supabase migration new create_initial_template_versions`
    - For each existing template, create version 1 with current snapshot:
      ```sql
      INSERT INTO charge_template_versions (template_id, version_number, snapshot, change_summary, created_at)
      SELECT
        id,
        1,
        jsonb_build_object(
          'template', to_jsonb(ct.*),
          'charges', (SELECT jsonb_agg(to_jsonb(ctc.*)) FROM charge_template_charges ctc WHERE ctc.template_id = ct.id)
        ),
        'Initial version created during migration',
        NOW()
      FROM charge_templates ct;
      ```
  - [ ] 3.6 Create function get_parent_templates
    - Function: `get_parent_templates(p_template_id UUID)`
    - Returns templates with fewer specificity that would match same criteria
    - Logic: Find templates with subset of locations and broader (or no) transport/container filters
  - [ ] 3.7 Create function compare_template_charges
    - Function: `compare_template_charges(p_template_id UUID, p_parent_template_id UUID)`
    - Returns: TABLE (charge_code_id UUID, status VARCHAR, parent_amount DECIMAL, template_amount DECIMAL)
    - Status values: 'missing', 'modified', 'added', 'unchanged'
  - [ ] 3.8 Create function create_template_version
    - Function: `create_template_version(p_template_id UUID, p_change_summary TEXT)`
    - Auto-increment version_number
    - Snapshot entire template + charges + taxes as JSONB
    - Returns new version_id
  - [ ] 3.9 Apply migrations and generate types
    - Ask user to run: `pnpm --filter web supabase db push`
    - Ask user to run: `pnpm supabase:web:typegen`
  - [ ] 3.10 Verify tests pass
    - Run ONLY the tests written in 3.1

**Acceptance Criteria:**
- Template versions tracked with full snapshots
- Existing templates have version 1 created
- Deviation tracking stores acknowledged differences
- Rate cards can reference specific template versions
- Helper functions work correctly
- All 3-4 tests pass

---

### Phase 4: Super Admin UI - Tax Management

#### Task Group 4: Tax Jurisdictions and Types Management
**Dependencies:** Task Group 1

- [ ] 4.0 Complete super admin tax management UI
  - [ ] 4.1 Write 3-4 focused tests for super admin tax UI
    - Test tax jurisdiction CRUD via server actions
    - Test tax type CRUD with jurisdiction filter
    - Test AdminGuard protection on page
    - Test form validation (required fields, unique codes)
  - [ ] 4.2 Create tax management page structure
    - Create: `/apps/web/app/admin/tax-management/page.tsx`
    - Tabs: "Jurisdictions" and "Tax Types"
    - AdminGuard protection
    - Load data using parallel Promise.all()
  - [ ] 4.3 Create TaxJurisdictionsTable component
    - Display: code, name, tax types count, is_active status
    - Actions: Edit, Toggle Active
    - File: `/apps/web/app/admin/tax-management/_components/tax-jurisdictions-table.tsx`
  - [ ] 4.4 Create CreateJurisdictionDialog component
    - Form: code (uppercase, max 10 chars), name (required)
    - Validation using Zod schema
    - Toast notifications for success/error
    - File: `/apps/web/app/admin/tax-management/_components/create-jurisdiction-dialog.tsx`
  - [ ] 4.5 Create TaxTypesTable component
    - Display: jurisdiction, code, name, default_rate (%), is_active
    - Filter dropdown by jurisdiction
    - Actions: Edit, Toggle Active
    - File: `/apps/web/app/admin/tax-management/_components/tax-types-table.tsx`
  - [ ] 4.6 Create CreateTaxTypeDialog component
    - Form: jurisdiction (select), code (uppercase), name, description, default_rate
    - Validation: unique (jurisdiction, code)
    - File: `/apps/web/app/admin/tax-management/_components/create-tax-type-dialog.tsx`
  - [ ] 4.7 Create server actions for tax CRUD
    - File: `/apps/web/app/admin/tax-management/_lib/tax-actions.ts`
    - Use `adminAction` wrapper for admin-only access
    - Actions: createJurisdiction, updateJurisdiction, toggleJurisdiction, createTaxType, updateTaxType, toggleTaxType
    - Schemas: `/apps/web/app/admin/tax-management/_lib/schema/tax-schemas.ts`
  - [ ] 4.8 Add sidebar navigation entry
    - File: `/apps/web/app/admin/_components/admin-sidebar.tsx`
    - Add "Tax Configuration" under "Platform Configuration" section
    - Icon: Receipt or Percent from lucide-react
  - [ ] 4.9 Verify tests pass
    - Run ONLY the tests written in 4.1

**Acceptance Criteria:**
- Super admin can manage tax jurisdictions
- Super admin can manage tax types per jurisdiction
- Proper validation and error handling with toast notifications
- Sidebar navigation updated
- All 3-4 tests pass

---

### Phase 5: Team Admin UI - Account Tax Rates

#### Task Group 5: Account Tax Rate Configuration
**Dependencies:** Task Groups 1, 4

- [ ] 5.0 Complete team admin tax rates UI
  - [ ] 5.1 Write 3-4 focused tests for team admin tax UI
    - Test tax_rates.view permission check on page load
    - Test tax_rates.manage permission check for edit actions
    - Test rate CRUD via server actions
    - Test effective date range validation
  - [ ] 5.2 Create account tax rates page
    - Create: `/apps/web/app/home/[account]/settings/tax-rates/page.tsx`
    - Permission check: Redirect if no tax_rates.view permission
    - Group rates by jurisdiction with collapsible sections
  - [ ] 5.3 Create AccountTaxRatesTable component
    - Display: jurisdiction, tax type, rate (%), effective_from, effective_to, status
    - Actions: Edit, Delete (if tax_rates.manage permission)
    - Empty state: "No tax rates configured. Add rates for applicable jurisdictions."
    - File: `/apps/web/app/home/[account]/settings/tax-rates/_components/account-tax-rates-table.tsx`
  - [ ] 5.4 Create SetTaxRateDialog component
    - Form: jurisdiction (select), tax type (filtered by jurisdiction), rate, effective_from, effective_to (optional)
    - Validation: rate > 0, effective_from required, effective_to > effective_from if provided
    - File: `/apps/web/app/home/[account]/settings/tax-rates/_components/set-tax-rate-dialog.tsx`
  - [ ] 5.5 Create server actions for account tax rates
    - File: `/apps/web/app/home/[account]/settings/tax-rates/_lib/server/tax-rate-actions.ts`
    - Use `enhanceAction` with auth and permission checks
    - Actions: getAccountTaxRates, setAccountTaxRate, deleteAccountTaxRate
    - Permission: `tax_rates.manage` for write operations
  - [ ] 5.6 Add settings sidebar navigation entry
    - Add "Tax Rates" under account settings
    - Only show if user has tax_rates.view permission
  - [ ] 5.7 Verify tests pass
    - Run ONLY the tests written in 5.1

**Acceptance Criteria:**
- Team admins can view tax rates for their account
- Team admins with tax_rates.manage can set/update/delete rates
- Rates grouped by jurisdiction for clarity
- Effective date ranges validated
- All 3-4 tests pass

---

### Phase 6: Template UI Enhancements

#### Task Group 6: Multi-Select and Tax in Templates
**Dependencies:** Task Groups 2, 5

- [ ] 6.0 Complete template UI enhancements
  - [ ] 6.1 Write 4-5 focused tests for template UI
    - Test multi-select components save/load junction data
    - Test ChargeTaxSelector saves taxes per charge
    - Test currency per charge is saved correctly
    - Test junction table sync on template update
    - Test empty selection = wildcard behavior
  - [ ] 6.2 Create MultiSelectTransportMode component
    - Multi-select dropdown for transport modes
    - "All Transport Modes" chip shown when nothing selected (wildcard)
    - Selected modes shown as removable chips
    - Use existing transport modes from useTransportModes hook
    - File: `/apps/web/app/home/[account]/charge-templates/_components/multi-select-transport-mode.tsx`
  - [ ] 6.3 Create MultiSelectContainerType component
    - Multi-select dropdown for container types
    - "All Container Types" chip when empty (wildcard)
    - File: `/apps/web/app/home/[account]/charge-templates/_components/multi-select-container-type.tsx`
  - [ ] 6.4 Create MultiSelectContainerSize component
    - Multi-select dropdown for container sizes
    - "All Sizes" chip when empty (wildcard)
    - File: `/apps/web/app/home/[account]/charge-templates/_components/multi-select-container-size.tsx`
  - [ ] 6.5 Create ChargeTaxSelector component
    - Per-charge tax type multi-select
    - Filter by jurisdictions relevant to account (based on account_tax_rates)
    - Show tax name + rate in dropdown
    - Optional rate override input
    - Show calculated tax preview (amount × rate)
    - File: `/apps/web/app/home/[account]/charge-templates/_components/charge-tax-selector.tsx`
  - [ ] 6.6 Update TemplateChargesEditor to include taxes and currency
    - Add currency column (select from common currencies)
    - Add tax column with ChargeTaxSelector
    - Show tax summary per charge
    - File: `/apps/web/app/home/[account]/charge-templates/_components/template-charges-editor.tsx`
  - [ ] 6.7 Update CreateChargeTemplateDialog
    - Replace single-select with multi-select components
    - Pass selected junction values to server action
    - Update form validation for new structure
  - [ ] 6.8 Update server actions for junction tables and taxes
    - Update createChargeTemplateAction:
      - Insert junction entries after template creation
      - Insert charge taxes after charge creation
    - Update updateChargeTemplateAction:
      - Delete old junction entries, insert new ones
      - Sync charge taxes
    - Update deleteChargeTemplateAction:
      - Cascades handled by FK ON DELETE CASCADE
  - [ ] 6.9 Verify tests pass
    - Run ONLY the tests written in 6.1

**Acceptance Criteria:**
- Multi-select UI for transport modes, container types, sizes
- Per-charge tax configuration with rate override option
- Currency per charge supported
- Junction table data properly synced on create/update/delete
- All 4-5 tests pass

---

### Phase 7: Inheritance Validation UI

#### Task Group 7: Inheritance Warning and Deviation Tracking
**Dependencies:** Task Group 3, 6

- [ ] 7.0 Complete inheritance validation UI
  - [ ] 7.1 Write 3-4 focused tests for inheritance validation
    - Test findParentTemplates returns correct results
    - Test InheritanceWarningDialog blocks save until acknowledged
    - Test "Add Missing Charges" copies charges from parent
    - Test deviation record created on acknowledgment
  - [ ] 7.2 Create template inheritance service
    - Function: findParentTemplates(templateData) - calls DB function
    - Function: compareWithParent(templateData, parentId) - calls DB function
    - Function: getMissingCharges(templateData, parentId)
    - Function: saveDeviation(templateId, parentId, deviations, reason)
    - File: `/apps/web/app/home/[account]/charge-templates/_lib/server/template-inheritance.service.ts`
  - [ ] 7.3 Create InheritanceWarningDialog component
    - Props: parentTemplate, missingCharges, modifiedCharges, onAddMissing, onAcknowledge, onCancel
    - Display: Parent template name, specificity comparison
    - List missing charges with amounts
    - List modified charges showing differences
    - Impact explanation text:
      ```
      "If you proceed without these charges, rate cards matching
      [your template locations] will NOT include them, while less
      specific routes will. This may cause pricing inconsistencies."
      ```
    - Actions: "Add Missing Charges", "Acknowledge & Proceed", "Cancel"
    - Require reason input for "Acknowledge & Proceed"
    - File: `/apps/web/app/home/[account]/charge-templates/_components/inheritance-warning-dialog.tsx`
  - [ ] 7.4 Integrate inheritance check into template save flow
    - Before save in createChargeTemplateAction:
      1. Call findParentTemplates
      2. If parent found, call compareWithParent
      3. If deviations found, return { requiresAcknowledgment: true, parent, deviations }
      4. UI shows InheritanceWarningDialog
      5. On acknowledgment, re-call action with acknowledged: true, reason: string
      6. Save deviation record
  - [ ] 7.5 Create DeviationBadge component
    - Show warning icon on template list if has deviations
    - Tooltip shows: "This template deviates from [parent name]: X charges excluded, Y modified"
    - File: `/apps/web/app/home/[account]/charge-templates/_components/deviation-badge.tsx`
  - [ ] 7.6 Update ChargeTemplatesList to show deviations
    - Add deviation indicator column
    - Show parent template name if exists
    - Link to view deviation details
  - [ ] 7.7 Verify tests pass
    - Run ONLY the tests written in 7.1

**Acceptance Criteria:**
- Users warned about inheritance deviations before save
- Save blocked until user acknowledges (with required reason)
- "Add Missing Charges" correctly copies from parent
- Clear explanation of impact if deviations ignored
- Deviations tracked and visible in template list
- All 3-4 tests pass

---

### Phase 8: Version Tracking and Notifications

#### Task Group 8: Template Versioning and Rate Card Impact
**Dependencies:** Task Groups 3, 7

- [ ] 8.0 Complete versioning and notification system
  - [ ] 8.1 Write 4-5 focused tests for versioning and notifications
    - Test version created on template save
    - Test getAffectedRateCards returns correct count
    - Test notifications sent to LSP and Vendor
    - Test RateCardUpgradeButton applies new version
    - Test version history displays correctly
  - [ ] 8.2 Create template version service
    - Function: createVersion(templateId, changeSummary) - calls DB function
    - Function: getVersionHistory(templateId)
    - Function: getVersionSnapshot(versionId)
    - Function: compareVersions(versionId1, versionId2)
    - File: `/apps/web/app/home/[account]/charge-templates/_lib/server/template-version.service.ts`
  - [ ] 8.3 Create rate card impact service
    - Function: getAffectedRateCards(templateId) - returns count and details
    - Function: getAffectedUsers(templateId) - returns LSP owner + Vendor creators
    - Function: notifyAffectedUsers(templateId, changeSummary, affectedRateCards)
    - File: `/apps/web/app/home/[account]/charge-templates/_lib/server/rate-card-impact.service.ts`
  - [ ] 8.4 Create TemplateVersionHistory component
    - Show version list: version number, date, created_by, change_summary
    - Expandable to view snapshot details
    - Link to compare with current version
    - File: `/apps/web/app/home/[account]/charge-templates/_components/template-version-history.tsx`
  - [ ] 8.5 Create TemplateUpdateImpactDialog component
    - Show before saving template changes (not on first create)
    - Display: "This will create version X"
    - Show affected rate cards count (linked vs overridden)
    - Checkbox: "Notify affected users" (default checked)
    - Show who will be notified (LSP admin, X vendors)
    - Actions: "Save & Notify", "Save Without Notifying", "Cancel"
    - File: `/apps/web/app/home/[account]/charge-templates/_components/template-update-impact-dialog.tsx`
  - [ ] 8.6 Create notification for template changes
    - Notification type: 'TEMPLATE_UPDATED'
    - Add to notifications table if it exists, or create simple notification record
    - Recipients: LSP account (owner) + Vendor accounts (rate card creators)
    - Content: template name, change summary, affected rate card count
  - [ ] 8.7 Create RateCardUpgradeButton component
    - Show on rate cards with outdated template version
    - Compare current charges with new version
    - Preview dialog showing changes before applying
    - Apply: Update charges to new template version, set template_version_id
    - File: `/apps/web/app/home/[account]/rate-cards/_components/rate-card-upgrade-button.tsx`
  - [ ] 8.8 Update template save flow to create versions
    - On update (not create): Check for existing versions
    - Auto-generate change_summary: "Added X charges, modified Y, removed Z"
    - Call createVersion after successful save
    - Show TemplateUpdateImpactDialog before final save
  - [ ] 8.9 Verify tests pass
    - Run ONLY the tests written in 8.1

**Acceptance Criteria:**
- Template versions created automatically on changes
- Version history viewable per template
- Affected rate cards identified and counted
- Notifications sent to LSPs and Vendors
- Rate cards can be upgraded to new template versions
- All 4-5 tests pass

---

### Phase 9: Testing & Quality Assurance

#### Task Group 9: Test Review & Gap Analysis
**Dependencies:** Task Groups 1-8

- [ ] 9.0 Review and fill critical test gaps
  - [ ] 9.1 Review existing tests from Task Groups 1-8
    - Group 1: 3-4 tests (tax tables, RLS)
    - Group 2: 3-4 tests (junction tables, matching)
    - Group 3: 3-4 tests (versioning, inheritance)
    - Group 4: 3-4 tests (super admin UI)
    - Group 5: 3-4 tests (team admin UI)
    - Group 6: 4-5 tests (template UI)
    - Group 7: 3-4 tests (inheritance validation)
    - Group 8: 4-5 tests (versioning, notifications)
    - Total existing: ~27-35 tests
  - [ ] 9.2 Identify critical gaps (max 10 additional tests)
    - End-to-end: Create template with taxes → Match on rate card → Apply charges
    - End-to-end: Update template → Version created → Notification sent → Upgrade rate card
    - Edge case: Template with all wildcards matches any rate card
    - Edge case: Multiple parent templates (most specific parent used)
    - Permission edge case: User without tax_rates.manage cannot edit rates
  - [ ] 9.3 Write up to 10 additional strategic tests
    - Focus on integration points between components
    - Test complete workflows end-to-end
    - Skip exhaustive edge cases
  - [ ] 9.4 Run feature-specific test suite
    - Run ALL tests from Task Groups 1-8 plus new tests
    - Expected total: ~37-45 tests
    - Verify all pass before feature completion

**Acceptance Criteria:**
- All tests from implementation groups pass (~27-35)
- Up to 10 additional tests for critical gaps
- Total tests: ~37-45
- End-to-end workflows verified

---

## Execution Order

```
Phase 1 & 2 (Parallel - Database):
  |-- Task Group 1: Tax Configuration Tables (3-4 tests)
  |-- Task Group 2: Junction Tables for Multi-Select (3-4 tests)
      |
      v
Phase 3 (Database):
  |-- Task Group 3: Version Tracking and Deviation Tables (3-4 tests)
      |
      v
Phase 4 & 5 (Parallel - UI):
  |-- Task Group 4: Super Admin Tax Management UI (3-4 tests)
  |-- Task Group 5: Team Admin Tax Rates UI (3-4 tests)
      |
      v
Phase 6 (UI):
  |-- Task Group 6: Multi-Select and Tax in Templates (4-5 tests)
      |
      v
Phase 7 (UI):
  |-- Task Group 7: Inheritance Validation UI (3-4 tests)
      |
      v
Phase 8 (UI):
  |-- Task Group 8: Template Versioning and Rate Card Impact (4-5 tests)
      |
      v
Phase 9 (Testing):
  |-- Task Group 9: Test Review & Gap Analysis (max 10 additional tests)
```

---

## Technical Notes

### RLS Policy Patterns

**For tables managed by super admin:**
```sql
-- Read: All authenticated users
CREATE POLICY "table_read" ON table FOR SELECT TO authenticated USING (true);
-- Manage: Super admin only
CREATE POLICY "table_manage" ON table FOR ALL TO authenticated
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
```

**For account-scoped tables:**
```sql
-- Read: Account members
CREATE POLICY "table_read" ON table FOR SELECT TO authenticated
  USING (public.has_role_on_account(account_id));
-- Manage: Users with specific permission
CREATE POLICY "table_manage" ON table FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), account_id, 'permission.name'::app_permissions))
  WITH CHECK (public.has_permission(auth.uid(), account_id, 'permission.name'::app_permissions));
```

**For child tables (inherit from parent):**
```sql
CREATE POLICY "child_access" ON child_table FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM parent_table p
      WHERE p.id = child_table.parent_id
      AND public.has_role_on_account(p.account_id)
    )
  );
```

### Specificity Scoring Formula

```typescript
function calculateSpecificity(template: ChargeTemplate): number {
  let score = 0;

  // Location dimensions (1 point each)
  if (template.origin_location_code) score += 1;
  if (template.pol_code) score += 1;
  if (template.pod_code) score += 1;
  if (template.destination_location_code) score += 1;

  // Junction dimensions (1 point if not wildcard)
  if (template.transportModes.length > 0) score += 1;
  if (template.containerTypes.length > 0) score += 1;
  if (template.containerSizes.length > 0) score += 1;

  return score; // Max: 7, Min: 1
}
```

### Junction Table Matching Query Pattern

```sql
-- Match transport mode (empty junction = wildcard)
AND (
  NOT EXISTS (
    SELECT 1 FROM charge_template_transport_modes
    WHERE template_id = ct.id
  )
  OR EXISTS (
    SELECT 1 FROM charge_template_transport_modes
    WHERE template_id = ct.id
    AND transport_mode = p_transport_mode
  )
)
```

---

## Files Summary

### New Files
- `/apps/web/app/admin/tax-management/` (page + components)
- `/apps/web/app/home/[account]/settings/tax-rates/` (page + components)
- `/apps/web/app/home/[account]/charge-templates/_components/multi-select-*.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/charge-tax-selector.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/inheritance-warning-dialog.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/deviation-badge.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/template-version-history.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/template-update-impact-dialog.tsx`
- `/apps/web/app/home/[account]/charge-templates/_lib/server/template-inheritance.service.ts`
- `/apps/web/app/home/[account]/charge-templates/_lib/server/template-version.service.ts`
- `/apps/web/app/home/[account]/charge-templates/_lib/server/rate-card-impact.service.ts`
- `/apps/web/app/home/[account]/rate-cards/_components/rate-card-upgrade-button.tsx`

### Modified Files
- `/apps/web/app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/template-charges-editor.tsx`
- `/apps/web/app/home/[account]/charge-templates/_components/charge-templates-list.tsx`
- `/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-actions.ts`
- `/apps/web/app/home/[account]/charge-templates/_lib/server/template-matching.service.ts`
- `/apps/web/app/admin/_components/admin-sidebar.tsx`
- `/apps/web/supabase/seed.sql` (add tax jurisdictions and types)

### Database Migrations (10-12 migrations)
- create_tax_jurisdictions
- create_tax_types
- create_account_tax_rates
- create_charge_template_taxes
- add_tax_rate_permissions
- create_template_transport_modes_junction
- create_template_container_types_junction
- create_template_container_sizes_junction
- migrate_templates_to_junction_tables
- create_template_versions
- create_template_deviations
- add_template_version_to_charges
- create_initial_template_versions
