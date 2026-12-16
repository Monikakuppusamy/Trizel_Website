# Specification: Charge Template Enhancements - Phase 2

## Goal

Enhance the location-based charge template system with:
1. Multi-select support for transport modes, container types, and sizes
2. Country-specific tax configuration at the charge level
3. Specificity scoring with inheritance validation and deviation tracking
4. Template versioning to track rate card impact

## User Stories

- As an LSP user, I want to create a single template that applies to multiple container types/sizes so I don't duplicate templates
- As a Team Admin, I want to configure tax rates specific to my account based on the countries we operate in
- As an LSP user, I want to be warned when creating a specific template that deviates from a less specific one
- As an LSP user, I want to be notified when template changes affect my existing rate cards

---

## 1. Multi-Select for Transport Mode, Container Type & Size

### Data Model Changes

**Junction Tables (normalized approach for scalability):**

```sql
-- Transport modes for a template (many-to-many)
charge_template_transport_modes (
  id UUID PRIMARY KEY,
  template_id UUID REFERENCES charge_templates(id) ON DELETE CASCADE,
  transport_mode transport_mode NOT NULL,
  UNIQUE (template_id, transport_mode)
)

-- Container types for a template (many-to-many)
charge_template_container_types (
  id UUID PRIMARY KEY,
  template_id UUID REFERENCES charge_templates(id) ON DELETE CASCADE,
  container_type_id UUID REFERENCES container_types(id) ON DELETE CASCADE,
  UNIQUE (template_id, container_type_id)
)

-- Container sizes for a template (many-to-many)
charge_template_container_sizes (
  id UUID PRIMARY KEY,
  template_id UUID REFERENCES charge_templates(id) ON DELETE CASCADE,
  container_size_id UUID REFERENCES container_sizes(id) ON DELETE CASCADE,
  UNIQUE (template_id, container_size_id)
)
```

**Migration from existing schema:**
- Remove single-value columns: `transport_mode`, `container_type_id`, `container_size_id` from `charge_templates`
- Migrate existing values to junction tables before dropping columns
- Update unique constraint to exclude these columns (handled via specificity scoring)

### Matching Logic

When matching templates:
1. If junction table is empty for a dimension → matches ALL values (wildcard)
2. If junction table has entries → invoice value must be IN the list
3. Query: Find templates where invoice's transport_mode/container_type/size is in the template's list OR list is empty

```sql
-- Matching condition per dimension
(
  NOT EXISTS (SELECT 1 FROM charge_template_transport_modes WHERE template_id = ct.id)
  OR EXISTS (SELECT 1 FROM charge_template_transport_modes WHERE template_id = ct.id AND transport_mode = p_transport_mode)
)
```

### UI Changes

- Replace single-select dropdowns with multi-select components
- Show selected items as chips/tags
- "All" option = no selections (wildcard matching)

---

## 2. Tax Configuration System

### Data Model

**Super Admin Managed (Global):**

```sql
-- Countries/regions where taxes apply
tax_jurisdictions (
  id UUID PRIMARY KEY,
  code VARCHAR(10) UNIQUE NOT NULL,  -- 'IN', 'SG', 'DE', 'US'
  name VARCHAR(100) NOT NULL,         -- 'India', 'Singapore'
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
)

-- Tax types per jurisdiction
tax_types (
  id UUID PRIMARY KEY,
  jurisdiction_id UUID REFERENCES tax_jurisdictions(id) ON DELETE CASCADE,
  code VARCHAR(20) NOT NULL,          -- 'CGST', 'SGST', 'IGST', 'VAT', 'GST'
  name VARCHAR(100) NOT NULL,         -- 'Central GST', 'State GST'
  description TEXT,
  default_rate DECIMAL(5,2),          -- Default rate (can be overridden by accounts)
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (jurisdiction_id, code)
)
```

**Team Admin Managed (Account-Specific):**

```sql
-- Account-specific tax rates
account_tax_rates (
  id UUID PRIMARY KEY,
  account_id UUID REFERENCES accounts(id) ON DELETE CASCADE,
  tax_type_id UUID REFERENCES tax_types(id) ON DELETE CASCADE,
  rate DECIMAL(5,2) NOT NULL,         -- e.g., 9.00 for 9%
  effective_from DATE,
  effective_to DATE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  UNIQUE (account_id, tax_type_id, effective_from)
)

-- Taxes applicable to each charge in a template
charge_template_charge_taxes (
  id UUID PRIMARY KEY,
  charge_id UUID REFERENCES charge_template_charges(id) ON DELETE CASCADE,
  tax_type_id UUID REFERENCES tax_types(id) ON DELETE CASCADE,
  -- Rate can be inherited from account_tax_rates or overridden here
  override_rate DECIMAL(5,2),         -- NULL = use account_tax_rates
  UNIQUE (charge_id, tax_type_id)
)
```

### Tax Flow

1. **Super Admin:**
   - Creates tax jurisdictions (India, Singapore, Germany, etc.)
   - Creates tax types per jurisdiction (India: CGST, SGST, IGST)
   - Sets default rates as guidance

2. **Team Admin (LSP):**
   - Configures their account's rates for each tax type
   - Can have different rates for different effective periods
   - Permission required: new `tax_rates.manage` permission

3. **Template Creation:**
   - Each charge has: currency + applicable taxes
   - Select which tax types apply to the charge
   - Optionally override rate for specific charge

4. **Invoice Validation:**
   - Calculate expected tax based on charge amount × tax rate
   - Compare with invoice tax amounts

### UI Components

**Super Admin:**
- Tax Jurisdictions management page
- Tax Types management page (with jurisdiction filter)

**Team Admin:**
- Account Tax Rates configuration page
- Permission: `tax_rates.manage`

**Template UI:**
- Per-charge tax selector (multi-select tax types)
- Show calculated tax preview

---

## 3. Specificity Scoring with Inheritance Validation

### Specificity Scoring System

```
Priority Order (most specific wins):
Score = sum of matched dimensions

Location Dimensions (1 point each):
- Origin specified: +1
- POL specified: +1
- POD specified: +1
- Destination specified: +1

Additional Dimensions:
- Transport modes specified (not wildcard): +1
- Container types specified (not wildcard): +1
- Container sizes specified (not wildcard): +1

Maximum score: 7 (all dimensions specified)
Minimum score: 1 (at least one location required)
```

### Inheritance Validation

When creating/updating a template:

1. **Find Parent Templates:**
   - Search for less specific templates that would match the same criteria
   - Example: Creating `CN→CNSHA→DEHAM→DE` finds parent `CN→DE`

2. **Compare Charges:**
   - Get all charges from parent template
   - Compare with charges in new template
   - Identify: Missing, Modified, Added charges

3. **Block Until Acknowledged:**
   ```
   ┌─────────────────────────────────────────────────────────────┐
   │  ⚠️ Template Inheritance Warning                            │
   ├─────────────────────────────────────────────────────────────┤
   │  This template is more specific than "CN → DE" template.    │
   │                                                             │
   │  Missing charges from parent template:                      │
   │  • Documentation Fee ($50.00)                               │
   │  • Customs Clearance ($120.00)                              │
   │                                                             │
   │  Impact if ignored:                                         │
   │  Rate cards matching CN→CNSHA→DEHAM→DE will NOT include    │
   │  these charges, while less specific routes will include     │
   │  them. This may cause pricing inconsistencies.              │
   │                                                             │
   │  [Add Missing Charges]  [Acknowledge & Proceed]  [Cancel]   │
   └─────────────────────────────────────────────────────────────┘
   ```

4. **Track Deviations:**
   ```sql
   charge_template_deviations (
     id UUID PRIMARY KEY,
     template_id UUID REFERENCES charge_templates(id) ON DELETE CASCADE,
     parent_template_id UUID REFERENCES charge_templates(id) ON DELETE SET NULL,
     charge_code_id UUID REFERENCES charge_codes(id),
     deviation_type VARCHAR(20) NOT NULL,  -- 'EXCLUDED', 'MODIFIED', 'ADDED'
     parent_charge_snapshot JSONB,          -- Original values from parent
     acknowledged_at TIMESTAMPTZ NOT NULL,
     acknowledged_by UUID REFERENCES auth.users(id),
     acknowledgment_reason TEXT
   )
   ```

---

## 4. Template Versioning and Rate Card Impact

### Version Tracking

```sql
-- Template versions (snapshot on each significant change)
charge_template_versions (
  id UUID PRIMARY KEY,
  template_id UUID REFERENCES charge_templates(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot JSONB NOT NULL,              -- Complete template + charges snapshot
  change_summary TEXT,                   -- "Added 2 charges, modified 1"
  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  UNIQUE (template_id, version_number)
)

-- Update rate_card_charges to reference version
ALTER TABLE rate_card_charges ADD COLUMN template_version_id UUID REFERENCES charge_template_versions(id);
```

### Impact Notification Flow

When a template is updated:

1. **Identify Affected Rate Cards:**
   ```sql
   SELECT DISTINCT rc.id, rc.account_id, rc.vendor_account_id
   FROM rate_cards rc
   JOIN rate_card_charges rcc ON rcc.rate_card_id = rc.id
   WHERE rcc.original_template_id = updated_template_id
     AND rcc.is_template_linked = true;
   ```

2. **Create Notifications:**
   - Notify LSP (template owner)
   - Notify Vendor (rate card creator) if different from LSP
   - Include: affected rate card count, change summary

3. **Rate Card Upgrade Options:**
   - "Upgrade" button on rate card to apply new template version
   - Bulk upgrade option for multiple rate cards
   - Preview changes before applying

### UI for Impact Management

**Template Update Dialog:**
```
┌─────────────────────────────────────────────────────────────┐
│  Saving Template Changes                                     │
├─────────────────────────────────────────────────────────────┤
│  This will create version 3 of this template.               │
│                                                             │
│  Impact:                                                    │
│  • 12 rate cards are using previous versions                │
│  • 8 rate cards have linked charges (will be notified)      │
│  • 4 rate cards have overridden charges (unaffected)        │
│                                                             │
│  ☑ Notify affected users                                    │
│                                                             │
│  [Save & Notify]  [Cancel]                                  │
└─────────────────────────────────────────────────────────────┘
```

---

## Out of Scope

- Automatic propagation of template changes to existing rate cards (manual upgrade only)
- Template approval workflow
- Template import/export between accounts
- Tax calculation on invoice extraction (separate feature)
- Historical tax rate lookups for past invoices

---

## Migration Strategy

1. **Phase 1: Add New Tables (non-breaking)**
   - Create junction tables for multi-select
   - Create tax tables
   - Create deviation tracking table
   - Create version tracking table

2. **Phase 2: Migrate Existing Data**
   - Move existing single-value selections to junction tables
   - Set initial version for existing templates

3. **Phase 3: Update Application Code**
   - Update template CRUD to use junction tables
   - Add tax configuration UI
   - Add inheritance validation
   - Add version tracking

4. **Phase 4: Remove Old Columns (cleanup)**
   - Remove deprecated single-value columns from charge_templates
   - Update unique constraints

---

## Permissions

New permissions needed:

```sql
-- Tax management for team admins
'tax_rates.view'    -- View account tax rates
'tax_rates.manage'  -- Create/update/delete account tax rates

-- Add to app_permissions enum
ALTER TYPE app_permissions ADD VALUE 'tax_rates.view';
ALTER TYPE app_permissions ADD VALUE 'tax_rates.manage';
```

---

## Files to Create/Modify

### Database Migrations
- `[timestamp]_create_tax_tables.sql` - Tax jurisdictions, types, rates
- `[timestamp]_create_template_junction_tables.sql` - Multi-select support
- `[timestamp]_create_deviation_tracking.sql` - Inheritance validation
- `[timestamp]_create_template_versions.sql` - Version tracking
- `[timestamp]_migrate_template_data.sql` - Data migration
- `[timestamp]_add_tax_permissions.sql` - New permissions

### Super Admin UI
- `/apps/web/app/admin/tax-management/page.tsx`
- `/apps/web/app/admin/tax-management/_components/`

### Team Admin UI
- `/apps/web/app/home/[account]/settings/tax-rates/page.tsx`
- `/apps/web/app/home/[account]/settings/tax-rates/_components/`

### Template Components
- Update: `/apps/web/app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx`
- Update: `/apps/web/app/home/[account]/charge-templates/_components/template-charges-editor.tsx`
- New: `/apps/web/app/home/[account]/charge-templates/_components/inheritance-warning-dialog.tsx`
- New: `/apps/web/app/home/[account]/charge-templates/_components/template-tax-selector.tsx`

### Services
- Update: `/apps/web/app/home/[account]/charge-templates/_lib/server/template-matching.service.ts`
- New: `/apps/web/app/home/[account]/charge-templates/_lib/server/template-inheritance.service.ts`
- New: `/apps/web/app/home/[account]/charge-templates/_lib/server/template-version.service.ts`
