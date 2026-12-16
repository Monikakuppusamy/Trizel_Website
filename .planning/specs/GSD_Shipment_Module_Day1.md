# GSD Spec: Shipment Module — Day 1 (Database + Core CRUD + List Page MVP)

**Date:** Feb 25, 2026  
**Author:** Vijay Viswanathan  
**Branch:** `feat/shipment-tracking-v1`  
**Source Spec:** Trizel_Shipment_Module_Spec_v1.2  
**Sprint:** 3 (of 7)  
**Estimated Time:** 6 hours  

---

## CONTEXT (from /gsd:discuss)

### What We're Building
Greenfield Shipment Tracking module for Lovisa Holdings. No existing schema, server actions, or UI exist. Current `shipments/page.tsx` shows "Coming soon." placeholder.

### Key Decisions (Pre-Resolved)
- **Data Model:** PO → Shipment (HBL) → Container (M:N via junction table) per Nagi's Ocean Freight Data Hierarchy v1.1
- **14 milestones:** Order Placement → Booking → Empty Pickup → Container Loading → Gate-In → ETD/ATD → ETA/ATA → Customs → Target Delivery → Actual Delivery → Empty Return
- **3 phases:** Origin (Order Placement → ATD), In-Transit (ATD → ATA), Final Mile (ATA → Empty Return)
- **Phase 1 scope:** Template upload only (no forwarder org access), FCL only
- **Portal split:** Customer sees all shipments across all LSPs; LSP sees only their assigned shipments (RLS-filtered)
- **Status lifecycle:** Created → Booked → In Transit → Arrived → Customs → Delivered → Completed

### Day 1 Goal
Get the data layer working + replace "Coming soon" with a real, functional shipment list page. This is the foundation everything else builds on.

---

## TRIZEL CODEBASE PATTERNS (MUST FOLLOW)

### Theme & Colors (`shadcn_trizel_blue.css`)
```
--primary: 184 95% 41%          (Trizel teal/cyan — hsl(184, 95%, 41%) ≈ #05b4d4)
--primary-foreground: 60 9% 98% (near-white text on primary)
--background: 184 20% 97%       (light teal-tinted background)
--foreground: 20 14% 4%         (near-black text)
--card: 0 0% 100%               (pure white cards)
--muted: 184 10% 95%            (light muted backgrounds)
--muted-foreground: 25 6% 45%   (gray text)
--destructive: 0 82% 59%        (red for errors/warnings)
--border: 184 10% 89%           (light teal-tinted borders)
--radius: 0.95rem               (rounded corners)
--sidebar-background: 184 15% 96%
--sidebar-primary: 184 95% 38%
```

### UI Components
- **Component library:** Shadcn UI (`@kit/ui/*`) — Tailwind CSS v4
- **Use Tailwind utility classes** referencing CSS variables: `bg-primary`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-card`, `rounded-lg` (maps to --radius)
- **DO NOT hardcode hex colors** — always use Tailwind semantic classes
- **DO NOT use wireframe fonts** (DM Sans, DM Mono, Space Grotesk are wireframe-only) — the app uses whatever font the Tailwind/Shadcn config defines

### Page Structure Pattern (from invoices/page.tsx)
```tsx
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';

// Server Component (async function, no 'use client')
export default async function ShipmentsPage(props: ShipmentsPageProps) {
  const { account: accountSlug } = await props.params;
  const client = getSupabaseServerClient();
  
  // 1. Get account with account_type
  const { data: account } = await client
    .from('accounts')
    .select('id, name, slug, account_type')
    .eq('slug', accountSlug)
    .single();
  
  // 2. Check LSP vs Customer
  const isLspAccount = account.account_type === 'lsp';
  
  // 3. Render different dashboards based on account type
  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={isLspAccount ? "Shipment Tasks" : "Shipment Tracking"}
        description={<AppBreadcrumbs />}
      />
      <PageBody>
        {/* Dashboard component here */}
      </PageBody>
    </>
  );
}
```

### File Organization Pattern (from invoices/)
```
apps/web/app/home/[account]/shipments/
├── page.tsx                    # Server Component (entry point)
├── _components/                # Client components
│   ├── shipment-dashboard.tsx  # Customer dashboard
│   └── lsp-shipment-dashboard.tsx  # LSP dashboard
├── _lib/
│   └── server/
│       └── shipment-queries.ts # Server-side data queries
├── [id]/                       # Detail page (later)
│   └── page.tsx
└── upload/                     # Upload flow (later)
    └── page.tsx
```

### Database Pattern
- **Schema files:** `apps/web/supabase/schemas/` (numbered, e.g., `63-shipment-tracking.sql`)
- **Migrations:** `apps/web/supabase/migrations/` (timestamped)
- **RLS:** All tables have `account_id` column + RLS policies using `has_role_on_account()`, `is_team_member()` helpers
- **UUID primary keys:** `gen_random_uuid()`
- **Timestamps:** `created_at TIMESTAMPTZ DEFAULT now()`, `updated_at TIMESTAMPTZ DEFAULT now()`

### Server Action Pattern
```tsx
// Using enhanceAction from @kit/next/actions
import { enhanceAction } from '@kit/next/actions';
import { z } from 'zod';

const schema = z.object({ /* ... */ });

export const createShipment = enhanceAction(
  async (data, user) => { /* ... */ },
  { schema }
);
```

### Workspace Context
- `useUserWorkspace()` — personal account context
- `useTeamAccountWorkspace()` — team/org account context
- Available in client components for getting current account_id

---

## TASK PLAN (/gsd:plan)

### Task 1: Database Schema Migration
**Files:**
- `apps/web/supabase/schemas/63-shipment-tracking.sql` (new)
- `apps/web/supabase/migrations/YYYYMMDDHHMMSS_shipment-tracking.sql` (new)

**Action:**
Create 5 tables per spec v1.2:

1. **`shipments`** — Primary entity (30+ columns)
   - `id` UUID PK, `account_id` UUID FK → accounts (RLS key)
   - `po_number` VARCHAR(50) NOT NULL, UNIQUE per account_id
   - `shipment_number` VARCHAR(50) (HBL)
   - `container_number` VARCHAR(20) (ISO container ID)
   - `vendor_relationship_id` UUID FK (links to forwarder/LSP)
   - `destination_location` VARCHAR(255)
   - 14 milestone DATE fields: `order_placement_date` (required), `booking_date`, `empty_pickup_date`, `container_loading_date`, `gate_in_date`, `etd`, `atd`, `eta`, `ata`, `customs_clearance_date`, `target_delivery_date`, `actual_delivery_date`, `empty_return_date`
   - `status` VARCHAR(20) DEFAULT 'created' — CHECK constraint for lifecycle values
   - `phase` VARCHAR(20) — 'origin' | 'in_transit' | 'final_mile' (computed from milestones)
   - `is_at_risk` BOOLEAN DEFAULT false
   - `risk_reason` TEXT
   - `notes` TEXT
   - `created_at`, `updated_at` timestamps

2. **`shipment_containers`** — Junction table (M:N PO↔Container)
   - `id` UUID PK, `account_id` UUID FK
   - `shipment_id` UUID FK → shipments
   - `container_number` VARCHAR(20) NOT NULL
   - `seal_number` VARCHAR(30)
   - `container_type` VARCHAR(10) (e.g., '40HC', '20GP')
   - `created_at` timestamp

3. **`shipment_eta_history`** — ETD/ETA versioning
   - `id` UUID PK, `account_id` UUID FK
   - `shipment_id` UUID FK → shipments
   - `field_name` VARCHAR(10) — 'etd' or 'eta'
   - `previous_value` DATE, `new_value` DATE NOT NULL
   - `is_initial` BOOLEAN DEFAULT false
   - `changed_by` UUID FK → auth.users
   - `change_source` VARCHAR(20) — 'template' | 'manual' | 'system'
   - `created_at` timestamp

4. **`shipment_audit_log`** — All milestone changes
   - `id` UUID PK, `account_id` UUID FK
   - `shipment_id` UUID FK → shipments
   - `field_name` VARCHAR(50) NOT NULL
   - `old_value` TEXT, `new_value` TEXT
   - `changed_by` UUID FK → auth.users
   - `change_source` VARCHAR(20) — 'template' | 'manual' | 'system'
   - `reason` TEXT (required for manual overrides per BR-09)
   - `created_at` timestamp

5. **`shipment_lead_time_config`** — Per-org lead time benchmarks
   - `id` UUID PK, `account_id` UUID FK UNIQUE
   - `origin_days` INTEGER DEFAULT 21
   - `p2p_days` INTEGER (variable by lane)
   - `destination_days` INTEGER DEFAULT 7
   - `risk_threshold_days` INTEGER DEFAULT 7
   - `lane_origin` VARCHAR(10) (port code, e.g., 'SHA')
   - `lane_destination` VARCHAR(10) (port code, e.g., 'AUMEL')
   - `created_at`, `updated_at` timestamps

**RLS Policies (all tables):**
```sql
-- SELECT: team members can read
CREATE POLICY "Team members can read shipments"
  ON shipments FOR SELECT
  USING (has_role_on_account(account_id));

-- INSERT: owners and admins only
CREATE POLICY "Admins can create shipments"
  ON shipments FOR INSERT
  WITH CHECK (has_role_on_account(account_id, 'owner', 'admin'));

-- UPDATE: owners and admins only
CREATE POLICY "Admins can update shipments"
  ON shipments FOR UPDATE
  USING (has_role_on_account(account_id, 'owner', 'admin'));

-- DELETE: owners only
CREATE POLICY "Owners can delete shipments"
  ON shipments FOR DELETE
  USING (has_role_on_account(account_id, 'owner'));
```

**Verify:**
- `pnpm typecheck` passes
- Tables visible in Supabase Studio
- RLS policies active (test with different roles)

**Done:** All 5 tables created with RLS, types generated via `pnpm supabase:web:typegen`

---

### Task 2: Server-Side Query Functions
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` (new)

**Action:**
Create typed query functions (NOT server actions — these are read-only queries for Server Components):

```tsx
// 1. getShipmentDashboardData(accountId: string)
//    Returns: { shipments, stats: { total, atRisk, byPhase, byStatus } }
//    Query: SELECT * FROM shipments WHERE account_id = ? ORDER BY created_at DESC

// 2. getShipmentDetail(accountId: string, shipmentId: string)
//    Returns: { shipment, containers, etaHistory, auditLog }
//    Joins: shipment_containers, shipment_eta_history, shipment_audit_log

// 3. getLspShipments(accountId: string)
//    Returns: shipments filtered by vendor_relationship_id matching the LSP's account
//    For LSP portal view
```

Use `getSupabaseServerClient()` (standard, RLS-enforced).

**Verify:**
- TypeScript compiles clean
- Functions return correct types

**Done:** All 3 query functions typed and exported

---

### Task 3: Shipment List Page (Replace "Coming Soon")
**Files:**
- `apps/web/app/home/[account]/shipments/page.tsx` (replace existing)
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` (new)
- `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` (new)

**Action:**

**page.tsx** — Server Component following invoices pattern:
- Get account via slug
- Check `account_type` (lsp vs customer/shipper)
- Call appropriate query function
- Render `TeamAccountLayoutPageHeader` + `PageBody` + dashboard component

**shipment-dashboard.tsx** — Client Component ('use client'):
- KPI cards row: Total Shipments, At Risk, Origin, In Transit, Final Mile
- Tab bar: All Shipments | At Risk | Origin | In Transit | Final Mile
- Search bar + Filters button + Export All button
- Table component

**shipment-table.tsx** — Client Component:
Table columns (matching wireframe):
| Column | Width | Notes |
|--------|-------|-------|
| PO # | auto | Primary identifier |
| Shipment # | auto | HBL number |
| Container | auto | ISO container ID |
| Status | auto | Badge with color per status |
| Destination | auto | Build site |
| Phase | auto | Origin/In Transit/Final Mile |
| ETD | auto | Date format |
| ETA | auto | Date format |
| At Risk | auto | Yes/No indicator |

**UI Implementation Rules:**
- Use `@kit/ui` components: `Card`, `Badge`, `Table`, `Input`, `Button`, `Tabs`
- Tailwind classes only — NO inline styles, NO hardcoded colors
- Status badges: use Shadcn Badge variants:
  - `variant="default"` (primary/teal) for active states
  - `variant="destructive"` for at-risk
  - `variant="secondary"` for neutral states
  - `variant="outline"` for completed
- Phase colors: derive from Tailwind semantic classes
  - Origin: `bg-blue-50 text-blue-700`
  - In Transit: `bg-amber-50 text-amber-700`
  - Final Mile: `bg-green-50 text-green-700`
- Empty state: Replace "Coming soon" with "No shipments yet. Create your first shipment to get started."
- Table uses `text-sm` for data rows, `text-xs text-muted-foreground` for secondary info
- Heading uses `font-semibold` (not `font-bold` — matches existing pages)

**Verify:**
- Page loads without errors
- Shows empty state (no data yet)
- Breadcrumbs render correctly
- Page matches visual style of Invoice Validation page
- `pnpm typecheck` passes
- `pnpm lint:fix` passes

**Done:** Shipment list page renders with proper layout, KPIs, tabs, and table (empty state)

---

### Task 4: Create Shipment Server Action
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts` (new)

**Action:**
Create `createShipment` server action using `enhanceAction` pattern:

```tsx
const createShipmentSchema = z.object({
  accountId: z.string().uuid(),
  poNumber: z.string().min(1).max(50),
  orderPlacementDate: z.string().date(), // ISO date string
  destinationLocation: z.string().optional(),
  notes: z.string().optional(),
});
```

Business rules to enforce:
- BR-01: `order_placement_date` cannot be in the future
- BR-11: Only one active shipment per PO Number per org (check before insert)
- Auto-set `status: 'created'`, `phase: 'origin'`
- Insert audit log entry for creation

**Verify:**
- Can create a shipment via test
- Duplicate PO rejection works
- Future date rejection works
- Audit log entry created

**Done:** Server action creates shipments with validation, returns success/error

---

### Task 5: Seed Data + Integration Verification
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-seed.ts` (new, dev only)

**Action:**
Create seed script for 4 sample shipments matching wireframe data:

| PO # | Shipment # | Container | Status | Destination | Phase |
|------|-----------|-----------|--------|-------------|-------|
| LOV-2024-0847 | DSVSHA240201 | TCLU1234567 | In Transit | Melbourne DC | In Transit |
| LOV-2024-0923 | DSVSHA240215 | MSKU9876543 | At Risk | Sydney Store 12 | Origin |
| LOV-2024-1102 | YUSSHA240301 | CMAU5551234 | Booked | Brisbane DC | Origin |
| LOV-2024-1205 | SEKSHA240310 | HLXU7778899 | Delivered | Perth Store 3 | Final Mile |

Run seed, then verify:
- List page shows 4 shipments
- KPI cards show correct counts
- Tab filtering works
- Status badges render with correct colors
- Table is responsive

**Verify:**
- All 4 rows visible in table
- KPIs: Total=4, At Risk=1, Origin=2, In Transit=1, Final Mile=1
- Tab switching filters correctly
- Page visually matches Invoice Validation layout

**Done:** End-to-end working: seed data → query → render in table

---

## GIT WORKFLOW

```bash
# Before execute phase
git checkout -b feat/shipment-tracking-v1

# After Task 1
git add . && git commit -m "feat(shipments): add database schema — 5 tables with RLS"

# After Task 2
git add . && git commit -m "feat(shipments): add server-side query functions"

# After Task 3
git add . && git commit -m "feat(shipments): replace Coming Soon with list page MVP"

# After Task 4
git add . && git commit -m "feat(shipments): add createShipment server action with validation"

# After Task 5
git add . && git commit -m "feat(shipments): add seed data + integration verification"

# After verify passes
git push origin feat/shipment-tracking-v1
```

---

## WHAT'S NOT IN SCOPE FOR DAY 1 (deferred)

- Detail page (shipment drill-down) → Day 2
- Upload template flow (3-state) → Day 2-3
- LSP-specific dashboard → Day 2
- Email processing card → Day 3+
- Manual override with reason → Day 3+
- ETD/ETA versioning UI → Day 3+
- Lead time calculations & at-risk auto-flagging → Day 3+
- Export functionality → Day 4+

---

## VERIFICATION CHECKLIST (/gsd:verify)

- [ ] `pnpm typecheck` — zero errors
- [ ] `pnpm lint:fix` — zero warnings
- [ ] Migration applied cleanly to local Supabase
- [ ] Types regenerated (`pnpm supabase:web:typegen`)
- [ ] Shipment list page loads for Customer account
- [ ] Shipment list page loads for LSP account
- [ ] KPI cards render with correct counts
- [ ] Tab switching filters table rows
- [ ] Empty state shown when no data
- [ ] 4 seed shipments visible after seeding
- [ ] Status badges use Shadcn variants (not hardcoded colors)
- [ ] Page visually consistent with Invoice Validation page
- [ ] All 5 commits clean on `feat/shipment-tracking-v1`
