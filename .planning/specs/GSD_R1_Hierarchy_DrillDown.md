# GSD Spec: R1 — Flexible Hierarchy Drill-Down (MBL → HBL → Container)

**Date:** March 1, 2026  
**Author:** Vijay Viswanathan  
**Branch:** `feat/r1-hierarchy-drilldown`  
**Source Spec:** Trizel Addendum 1 Gap Analysis (R1-01 through R1-05)  
**Wireframe:** Trizel_R1_Wireframe_Nagi_Review.html (Nagi-approved March 1, 2026)  
**Sprint:** 3-4 (of 7)  
**Estimated Time:** 60-80 hours  

---

## CONTEXT (from /gsd:discuss)

### What We're Building
Extending the existing flat Shipment Tracking module (shipment = HBL) into a 3-level hierarchy: MBL → HBL → Container → PO. This introduces MBL as a first-class entity with its own database table and detail page, adds Container detail pages, enhances HBL detail with parent references, and builds a global search that resolves any reference type.

### What Already Exists (Baseline — v1.0)
- **5 tables:** shipments, shipment_containers, shipment_eta_history, shipment_audit_log, shipment_lead_time_config
- **Shipments table:** Flat model — one row per PO/HBL with 14 milestone date fields
- **shipment_containers:** Junction table (M:N PO ↔ Container) with container_number, seal_number, container_type
- **List page:** Working with KPI cards, tab filters (All/At Risk/Origin/In Transit/Final Mile), search by PO#/shipment#/container#, export, create shipment
- **Detail page:** PO NUMBER + SHIPMENT # header, metadata row (Origin Port, Destination, Order Date, Current ETA, Containers, LSP), collapsible containers section, 3-phase vertical milestone timeline (Origin/In Transit/Final Mile), Timeline | ETA History | Audit Log tabs
- **LSP portal:** Full edit access on assigned shipments (NOT read-only — per Nagi's correction March 1)
- **Template upload:** Working CSV/XLSX upload for milestone bulk updates
- **At-risk auto-flagging:** Lead time engine with configurable thresholds
- **Audit trail:** Full field-level change tracking with source attribution

### Key Decisions (Nagi-Approved March 1, 2026)
1. **MBL is a first-class entity** — new `master_bills` table, own detail page, own database table
2. **Global search resolves any reference type** — single search bar handles MBL/HBL/Container/PO with type-ahead dropdown showing entity badges
3. **LSPs have FULL EDIT ACCESS** at all hierarchy levels (MBL, HBL, Container) — they own the data. All changes recorded in audit log.
4. **Milestone inheritance:** Vessel milestones (ETD/ATD/ETA/ATA) live on MBL, inherited down to HBL and Container. Physical milestones (Empty Pickup/Loading/Gate-In) live on Container. Forwarder milestones (Booking/Customs) live on HBL.
5. **Hierarchy entry:** R1 covers LSP portal + Customer portal. Both portals get hierarchy navigation.
6. **R2 (Documents) and R4 (Notifications) deferred** — wireframed separately after R1 implementation

### Requirements Covered
| ID | Requirement | Status | This Milestone |
|----|-------------|--------|----------------|
| R1-01 | MBL → HBL → Container → PO hierarchy navigation | NEW | Full implementation |
| R1-02 | Initiate tracking from any of 4 reference points | PARTIAL | Global search with hierarchy resolver |
| R1-03 | Contextual milestone surfacing by entity level | PARTIAL | MBL=vessel, HBL=forwarder, Container=physical |
| R1-04 | M:N PO↔Container consolidated view | PARTIAL | Container detail page + PO linkage |
| R1-05 | Support all 4 cardinality scenarios (A-D) | PARTIAL | Edge case handling for all hierarchy shapes |

---

## TRIZEL CODEBASE PATTERNS (MUST FOLLOW)

### Theme & Colors (`shadcn_trizel_blue.css`)
```
--primary: 184 95% 41%          (Trizel teal/cyan)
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

**CRITICAL — Dark Theme:**
The running app renders in DARK MODE. The wireframe screenshots confirm: `#0c0c0c` background, `#161616` cards, `#2a2a2a` borders. The app uses CSS variables that resolve differently in dark mode. DO NOT hardcode light or dark colors — use Tailwind semantic classes (`bg-card`, `text-foreground`, `border-border`, etc.) which auto-adapt to the active theme.

### UI Components
- **Component library:** Shadcn UI (`@kit/ui/*`) — Tailwind CSS v4
- **Use Tailwind utility classes** referencing CSS variables: `bg-primary`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-card`, `rounded-lg`
- **DO NOT hardcode hex colors** — always use Tailwind semantic classes
- **DO NOT use wireframe fonts** — the app uses system font stack via Tailwind config

### Page Structure Pattern (from existing shipments/page.tsx)
```tsx
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';

export default async function Page(props: PageProps) {
  const { account: accountSlug } = await props.params;
  const client = getSupabaseServerClient();
  // 1. Get account with account_type
  // 2. Check LSP vs Customer
  // 3. Render appropriate dashboard
}
```

### File Organization Pattern
```
apps/web/app/home/[account]/shipments/
├── page.tsx                     # Shipment list (MODIFY — add MBL column + global search)
├── _components/
│   ├── shipment-dashboard.tsx   # Customer dashboard (MODIFY)
│   ├── lsp-shipment-dashboard.tsx  # LSP dashboard (MODIFY — remove read-only, add hierarchy)
│   ├── shipment-table.tsx       # Table component (MODIFY — add MBL column)
│   ├── global-search.tsx        # NEW — hierarchy resolver search
│   ├── mbl-detail.tsx           # NEW — MBL detail page component
│   └── container-detail.tsx     # NEW — Container detail page component
├── _lib/
│   └── server/
│       ├── shipment-queries.ts  # MODIFY — add MBL + Container queries
│       └── shipment-actions.ts  # MODIFY — add MBL CRUD actions
├── [id]/
│   └── page.tsx                 # HBL detail (MODIFY — add parent MBL link)
├── mbl/
│   └── [id]/
│       └── page.tsx             # NEW — MBL detail page
└── container/
    └── [id]/
        └── page.tsx             # NEW — Container detail page
```

### Database Pattern
- Schema files: `apps/web/supabase/schemas/` (numbered)
- Migrations: `apps/web/supabase/migrations/` (timestamped)
- RLS: All tables have `account_id` + RLS policies using `has_role_on_account()`
- UUID primary keys, timestamptz timestamps
- Enums for constrained values

### Server Action Pattern
```tsx
import { enhanceAction } from '@kit/next/actions';
import { z } from 'zod';
export const createMasterBill = enhanceAction(
  async (data, user) => { /* ... */ },
  { schema }
);
```

---

## TASK PLAN (/gsd:plan)

### Phase 1: Database Schema Extension (MBL Entity)

#### Task 1.1: Create master_bills Table + Migration
**Files:**
- `apps/web/supabase/schemas/64-master-bills.sql` (new)
- `apps/web/supabase/migrations/YYYYMMDDHHMMSS_master-bills.sql` (new)

**Action:**
Create `master_bills` table — the new first-class MBL entity:

```sql
create table if not exists public.master_bills (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Identifiers
    mbl_number varchar(50) not null,

    -- Carrier / Vessel
    carrier_name varchar(100),          -- e.g. 'Maersk Line'
    vessel_name varchar(100),           -- e.g. 'Maersk Salalah'
    voyage_number varchar(50),          -- e.g. 'V.2603E'

    -- Route
    origin_port varchar(100),           -- e.g. 'Shanghai (SHA)'
    destination_port varchar(100),      -- e.g. 'Melbourne (MEL)'
    transhipment_port varchar(100),     -- e.g. 'Singapore (SGP)' — nullable

    -- Vessel Milestones (owned by MBL)
    etd date,                           -- Estimated Time of Departure
    atd date,                           -- Actual Time of Departure
    eta date,                           -- Estimated Time of Arrival
    ata date,                           -- Actual Time of Arrival

    -- Status
    status public.shipment_status default 'created' not null,

    -- Audit
    created_by uuid references auth.users,
    updated_by uuid references auth.users,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    -- Constraints
    unique(account_id, mbl_number)
);

comment on table public.master_bills is 'Master Bill of Lading — vessel-level grouping entity. One MBL per vessel booking.';
```

Indexes:
```sql
create index idx_master_bills_account on public.master_bills(account_id);
create index idx_master_bills_mbl_number on public.master_bills(account_id, mbl_number);
create index idx_master_bills_status on public.master_bills(account_id, status);
```

RLS Policies (same pattern as shipments):
```sql
-- SELECT: team members can read
CREATE POLICY "Team members can read master_bills"
  ON master_bills FOR SELECT USING (has_role_on_account(account_id));

-- INSERT: owners and admins
CREATE POLICY "Admins can create master_bills"
  ON master_bills FOR INSERT WITH CHECK (has_role_on_account(account_id, 'owner', 'admin'));

-- UPDATE: owners and admins
CREATE POLICY "Admins can update master_bills"
  ON master_bills FOR UPDATE USING (has_role_on_account(account_id, 'owner', 'admin'));
```

Audit trigger (reuse existing function):
```sql
create trigger master_bills_update_last_modified
  before update on public.master_bills
  for each row execute function public.update_shipment_last_modified();
```

#### Task 1.2: Add MBL Foreign Key to Shipments Table
**Files:**
- `apps/web/supabase/migrations/YYYYMMDDHHMMSS_add-mbl-to-shipments.sql` (new)

**Action:**
Add `master_bill_id` FK column to existing `shipments` table:

```sql
alter table public.shipments
  add column master_bill_id uuid references public.master_bills(id) on delete set null;

create index idx_shipments_master_bill on public.shipments(master_bill_id);

comment on column public.shipments.master_bill_id is 'Optional FK to parent MBL. NULL for shipments not yet linked to an MBL.';
```

**CRITICAL:** This is a nullable FK — existing shipments continue working without an MBL. New shipments can optionally link to an MBL.

#### Task 1.3: Add Shipment FK to shipment_containers Table
**Files:**
- Same migration as 1.2 or separate

**Action:**
The junction table already links containers to shipments. No structural change needed. But add container-level milestone fields:

```sql
alter table public.shipment_containers
  add column empty_pickup_date date,
  add column container_loading_date date,
  add column gate_in_date date;

comment on column public.shipment_containers.empty_pickup_date is 'Physical container milestone — pickup from depot';
comment on column public.shipment_containers.container_loading_date is 'Physical container milestone — loading at factory';
comment on column public.shipment_containers.gate_in_date is 'Physical container milestone — gate-in at origin port';
```

#### Task 1.4: Add MBL ETA History + Audit Log Support
**Files:**
- Same migration file

**Action:**
Extend `shipment_eta_history` and `shipment_audit_log` to support MBL:

```sql
-- ETA history can now reference MBL
alter table public.shipment_eta_history
  add column master_bill_id uuid references public.master_bills(id) on delete cascade;

-- Audit log can now reference MBL
alter table public.shipment_audit_log
  add column master_bill_id uuid references public.master_bills(id) on delete cascade;

-- Make shipment_id nullable in both (since an entry can now be for MBL OR shipment)
alter table public.shipment_eta_history
  alter column shipment_id drop not null;

alter table public.shipment_audit_log
  alter column shipment_id drop not null;

-- Add check: must have either shipment_id OR master_bill_id
alter table public.shipment_eta_history
  add constraint eta_history_entity_check
  check (shipment_id is not null or master_bill_id is not null);

alter table public.shipment_audit_log
  add constraint audit_log_entity_check
  check (shipment_id is not null or master_bill_id is not null);
```

#### Task 1.5: Regenerate Types + Verify
**Action:**
```bash
pnpm supabase:web:typegen
pnpm typecheck
```

**Verify:**
- All migrations apply cleanly
- Types regenerated with master_bills table
- Existing shipment queries still compile
- No breaking changes to existing pages

**Done:** Database extended with MBL entity, hierarchy FKs, container milestones, audit support. Zero impact on existing functionality.

**Git:**
```bash
git add . && git commit -m "feat(r1): add master_bills table + hierarchy schema extensions"
```

---

### Phase 2: Server-Side Queries + Actions (MBL + Container)

#### Task 2.1: MBL Query Functions
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-queries.ts` (new)

**Action:**
Create typed query functions for MBL:

```tsx
// 1. getMasterBills(accountId: string)
//    Returns: master_bills with linked HBL count, container count, PO count
//    Query: SELECT mb.*, COUNT(DISTINCT s.id) as hbl_count,
//           COUNT(DISTINCT sc.id) as container_count
//           FROM master_bills mb
//           LEFT JOIN shipments s ON s.master_bill_id = mb.id
//           LEFT JOIN shipment_containers sc ON sc.shipment_id = s.id
//           WHERE mb.account_id = ?

// 2. getMasterBillDetail(accountId: string, mblId: string)
//    Returns: { masterBill, linkedHbls[], allContainers[], etaHistory[], auditLog[] }
//    Joins: shipments (where master_bill_id = mblId), shipment_containers, eta_history, audit_log

// 3. getMasterBillByNumber(accountId: string, mblNumber: string)
//    Returns: single MBL by mbl_number (for search resolution)
```

#### Task 2.2: Container Detail Query Functions
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/container-queries.ts` (new)

**Action:**
```tsx
// 1. getContainerDetail(accountId: string, containerId: string)
//    Returns: { container, parentShipment, parentMbl, linkedPOs[], etaHistory[] }
//    Joins: shipment_containers → shipments → master_bills

// 2. getContainerByNumber(accountId: string, containerNumber: string)
//    Returns: container(s) matching number (for search resolution)
```

#### Task 2.3: Global Search / Hierarchy Resolver
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/hierarchy-search.ts` (new)

**Action:**
Create unified search function that resolves any reference type:

```tsx
// searchHierarchy(accountId: string, query: string)
// Returns: Array<{ type: 'mbl'|'hbl'|'container'|'po', id: string, ref: string, desc: string, status: string }>
//
// Search strategy (parallel queries):
// 1. master_bills WHERE mbl_number ILIKE %query%
// 2. shipments WHERE shipment_number ILIKE %query% OR po_number ILIKE %query%
// 3. shipment_containers WHERE container_number ILIKE %query%
//
// Return top 10 results, sorted by relevance (exact match first, then prefix, then contains)
// Each result includes entity badge type + description line for dropdown
```

#### Task 2.4: MBL Server Actions (CRUD)
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-actions.ts` (new)

**Action:**
Create server actions using `enhanceAction` pattern:

```tsx
// 1. createMasterBill — create MBL with vessel details
// 2. updateMasterBill — update vessel milestones (ETD/ATD/ETA/ATA) + carrier info
// 3. linkShipmentToMbl — set master_bill_id on existing shipment
// 4. unlinkShipmentFromMbl — clear master_bill_id
```

Business rules:
- MBL number unique per account
- Updating MBL vessel milestones creates audit log entries
- Updating MBL ETD/ETA creates eta_history entries (with master_bill_id)

#### Task 2.5: Update Existing Shipment Queries
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` (modify)

**Action:**
- `getShipmentDashboardData`: Add join to master_bills to return `mbl_number` per shipment row
- `getShipmentDetail`: Add master_bill data (carrier, vessel, vessel milestones) when `master_bill_id` is set
- `getLspShipments`: Same MBL join

**Verify:**
- All query functions typed and exported
- TypeScript compiles clean
- Existing list page still works with new MBL column (shows "—" for unlinked shipments)

**Done:** All server-side data access ready for R1 UI

**Git:**
```bash
git add . && git commit -m "feat(r1): add MBL + container queries, global search, MBL actions"
```

---

### Phase 3: Shipment List Page Enhancements

#### Task 3.1: Add MBL Column to Shipment Table
**Files:**
- `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` (modify)

**Action per wireframe Screen 1:**
Add "MBL #" column between "Shipment #" and "Container" columns.

| Column | Notes |
|--------|-------|
| PO # | Existing — no change |
| Shipment # | Existing — no change |
| **MBL #** | **NEW** — `text-purple-500` (purple), monospace font, clickable → navigates to MBL detail |
| Container | Existing — no change |
| Destination | Existing — no change |
| Status | Existing — no change |
| Phase | Existing — no change |
| ETD | Existing — no change |
| ETA | Existing — no change |
| At Risk | Existing — no change |
| Buffer | Existing — no change |

MBL column shows "—" when `master_bill_id` is null. Clickable link when present — navigates to `/home/[account]/shipments/mbl/[mblId]`.

#### Task 3.2: Global Search Component
**Files:**
- `apps/web/app/home/[account]/shipments/_components/global-search.tsx` (new)

**Action per wireframe Screen 1 search dropdown:**
Replace existing search input with enhanced global search:

- Same search input styling as current (`bg-card`, `border-border`, placeholder text)
- Add `⌘K` keyboard shortcut badge (right side of input)
- Update placeholder: "Search by PO #, shipment #, MBL #, or container..."
- On focus + typing: show dropdown with results from `searchHierarchy()`
- Each result row:
  - Entity badge (MBL=purple 🚢, HBL=blue 📋, Container=orange 📦, PO=green 🛒)
  - Reference number (monospace, bold)
  - Description line (muted text)
  - Status pill (right side)
  - Arrow icon → click navigates to correct detail page
- Dropdown header: "Results for '[query]' across all reference types"
- Debounce: 300ms on input before querying

#### Task 3.3: Update Dashboard Components
**Files:**
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` (modify)
- `apps/web/app/home/[account]/shipments/_components/lsp-shipment-dashboard.tsx` (modify)

**Action:**
- Replace existing search with GlobalSearch component
- Both dashboards use same GlobalSearch (LSP has full access, not read-only)
- No other KPI or tab changes needed

**Verify:**
- List page renders with new MBL column
- MBL shows purple text for linked shipments, "—" for unlinked
- Search dropdown appears on focus with entity badges
- Clicking search result navigates to correct entity page
- Existing tab filtering, KPIs, export all still work
- `pnpm typecheck` passes

**Done:** Screen 1 wireframe fully implemented

**Git:**
```bash
git add . && git commit -m "feat(r1): add MBL column to table + global hierarchy search"
```

---

### Phase 4: MBL Detail Page (NEW)

#### Task 4.1: MBL Detail Route + Server Component
**Files:**
- `apps/web/app/home/[account]/shipments/mbl/[id]/page.tsx` (new)

**Action per wireframe Screen 2:**
Server Component following existing shipment detail pattern:

```tsx
// 1. Get account via slug
// 2. Get MBL detail via getMasterBillDetail()
// 3. Render TeamAccountLayoutPageHeader + PageBody + MblDetail component
```

Breadcrumb: `Home > [Org Name] > Shipments > [MBL Number]`
Back link: "← Back to Shipments"

#### Task 4.2: MBL Detail Client Component
**Files:**
- `apps/web/app/home/[account]/shipments/_components/mbl-detail.tsx` (new)

**Action per wireframe Screen 2:**

**Header card** (matches existing shipment detail header style):
- Left: "MBL NUMBER" label (small caps, muted) + MBL number (24px, bold)
- Adjacent: "CARRIER" label + carrier name
- Right: Status pill
- Metadata row: VESSEL | VOYAGE | HBLs (count) | CONTAINERS (count) | POs (count)

**Vessel Timeline section:**
- Phase badge: "In Transit — 4 milestones"
- Vertical milestone stepper (same component as HBL detail):
  - ETD ([port]) — from master_bills.etd
  - ATD ([port]) — from master_bills.atd
  - ETA ([port]) — from master_bills.eta
  - ATA ([port]) — from master_bills.ata
- Edit pencil icons on each milestone (full edit access)

**House Bills of Lading section:**
- Section header: "House Bills of Lading" + count badge (blue)
- List rows, each showing:
  - HBL entity tag (blue badge)
  - HBL number (monospace, blue, clickable → HBL detail)
  - Forwarder name • container count • PO count (muted text)
  - Status pill
  - At Risk pill (if flagged, row has red background)
  - Arrow → icon

**Containers section:**
- Section header: "Containers" + count badge (orange)
- Table with columns: Container # | Type | HBL | Gate-In | Loading | Seal # | Status
- Each row clickable → Container detail page
- At Risk containers highlighted

**Verify:**
- MBL detail page loads with correct data
- All sections render matching wireframe Screen 2
- HBL rows are clickable → navigate to HBL detail
- Container rows are clickable → navigate to Container detail
- Edit pencil icons functional (trigger milestone update actions)
- Breadcrumb navigation works

**Done:** Screen 2 wireframe fully implemented

**Git:**
```bash
git add . && git commit -m "feat(r1): add MBL detail page with vessel timeline + linked entities"
```

---

### Phase 5: HBL Detail Enhancement (Parent MBL Link)

#### Task 5.1: Add Parent MBL Reference to HBL Detail
**Files:**
- `apps/web/app/home/[account]/shipments/[id]/page.tsx` (modify)
- Existing HBL detail component(s) (modify)

**Action per wireframe Screen 3:**

**Header changes:**
- Add "PARENT MBL" field to metadata row
- Value: MBL number in purple text, underlined, clickable → navigates to MBL detail page
- Shows "—" when shipment has no master_bill_id

**Breadcrumb change:**
- When shipment has MBL: `Home > [Org] > Shipments > [MBL Number] > [HBL Number]`
- When no MBL: `Home > [Org] > Shipments > [HBL Number]` (unchanged)

**Timeline enhancement:**
- After "In Transit" milestones section, add inheritance note:
  - "🔗 Vessel milestones inherited from MBL: [MBL_NUMBER]" (purple italic text)
  - MBL number is clickable → navigates to MBL detail

**No other changes to HBL detail** — existing Timeline, ETA History, Audit Log tabs remain exactly as-is.

**Verify:**
- HBL detail shows PARENT MBL when linked
- Purple clickable MBL link navigates correctly
- Breadcrumb includes MBL when linked
- Inheritance note shows under In Transit milestones
- Unlinked shipments render exactly as before (no regression)

**Done:** Screen 3 wireframe fully implemented

**Git:**
```bash
git add . && git commit -m "feat(r1): enhance HBL detail with parent MBL link + milestone inheritance"
```

---

### Phase 6: Container Detail Page (NEW)

#### Task 6.1: Container Detail Route + Server Component
**Files:**
- `apps/web/app/home/[account]/shipments/container/[id]/page.tsx` (new)

**Action per wireframe Screen 4:**
Server Component:
```tsx
// 1. Get account via slug
// 2. Get container detail via getContainerDetail()
// 3. Render with full hierarchy breadcrumb
```

Breadcrumb: `Home > [Org] > Shipments > [MBL Number] > [HBL Number] > [Container Number]`

#### Task 6.2: Container Detail Client Component
**Files:**
- `apps/web/app/home/[account]/shipments/_components/container-detail.tsx` (new)

**Action per wireframe Screen 4:**

**Header card:**
- Left: "CONTAINER NUMBER" label + container number (24px, bold)
- Adjacent: "TYPE" label + container type (e.g., "40HC")
- Right: Status pill
- Metadata row: SEAL # | PARENT HBL (blue, clickable) | PARENT MBL (blue, clickable) | PO (blue, clickable) | DESTINATION

**Physical Milestones section:**
- Phase badge: "Origin — 3 milestones"
- Sub-label: "Physical container milestones" (orange text)
- Vertical stepper:
  - Empty Pickup ([location]) — from shipment_containers.empty_pickup_date
  - Container Loading — from shipment_containers.container_loading_date
  - Gate-In to Port — from shipment_containers.gate_in_date
- Edit pencil icons on each

**Inherited Milestones section:**
- Phase badge: "In Transit — 2 milestones"
- Sub-label: "🔗 Inherited from MBL: [MBL_NUMBER]" (purple italic)
- Vertical stepper (inherited, no edit icons):
  - ATD ([port]) — from parent MBL
  - ETA ([port]) — from parent MBL
- Dates shown in purple italic to indicate inheritance

**Final Mile section:**
- Phase badge: "Final Mile — 4 milestones"
- Standard stepper: Customs Clearance, Target Delivery, Actual Delivery, Empty Return

**ETA Change History section:**
- Table matching wireframe Screen 4:
  - Columns: Date Changed | Field | Previous | New | Source | Changed By
  - Previous value: red strikethrough when not "—"
  - New value: green bold
  - Source: status pill (Template=blue, Manual=orange)
  - INITIAL badge for first entry

**Verify:**
- Container detail page loads with correct data
- Physical milestones show container-level dates
- Inherited milestones show MBL-level dates in purple
- Parent HBL and MBL links navigate correctly
- ETA history table renders with proper formatting
- Breadcrumb shows full hierarchy path

**Done:** Screen 4 wireframe fully implemented

**Git:**
```bash
git add . && git commit -m "feat(r1): add container detail page with physical + inherited milestones"
```

---

### Phase 7: LSP Hierarchy View (Full Edit Access)

#### Task 7.1: Update LSP Dashboard with Hierarchy Grouping
**Files:**
- `apps/web/app/home/[account]/shipments/_components/lsp-shipment-dashboard.tsx` (modify)

**Action per wireframe Screen 5:**

**Header changes:**
- Title: "Hierarchy View"
- Subtitle: "Navigate and edit shipments by MBL, HBL, Container, or PO"
- Badge: "✏️ FULL EDIT ACCESS" (green badge, green background)
- NO read-only restrictions anywhere

**MBL-grouped card:**
- Card header: MBL entity tag (purple) + MBL number (monospace, bold) + carrier/route info + Edit button + Status pill
- Each MBL card contains its linked HBLs

**HBL rows within MBL card:**
- HBL entity tag (blue) + HBL number (blue, clickable) + container count + Edit button + Status pill + At Risk pill (if flagged)
- Horizontal milestone progress bar:
  - 7 milestone dots: Booking → Pickup → Loading → Gate-In → ETD → ATD → ETA
  - Green dots = completed, blue outline = active/current, gray = pending
  - Red dots for at-risk HBLs
  - Connecting lines between dots (green for completed segments, gray for pending)
  - Labels below each dot (8px text)
  - Date below label (8px monospace)
- At-risk HBL rows have red background tint

**Upload zone (preserved):**
- Dashed border upload area
- Title: "Upload Milestone Template"
- Subtitle: "Drop your XLSX template here to bulk-update milestones for your assigned HBLs"
- Note: "You can also edit milestones directly via the edit controls above. All changes are recorded in the audit log."

**Verify:**
- LSP dashboard shows MBL-grouped hierarchy
- Edit buttons present on MBL and HBL levels
- Horizontal milestone progress bars render correctly
- At-risk highlighting works (red background + red dots)
- Upload zone preserved with updated messaging
- Full edit access — no read-only restrictions
- All navigation links work (MBL → MBL detail, HBL → HBL detail)

**Done:** Screen 5 wireframe fully implemented

**Git:**
```bash
git add . && git commit -m "feat(r1): update LSP dashboard with hierarchy grouping + full edit access"
```

---

### Phase 8: Seed Data + Integration Verification

#### Task 8.1: R1 Seed Data
**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/r1-seed.ts` (new, dev only)

**Action:**
Create seed data matching wireframe exactly:

**Master Bills:**
| MBL # | Carrier | Vessel | Voyage | Origin | Destination | ETD | ATD | ETA | Status |
|-------|---------|--------|--------|--------|-------------|-----|-----|-----|--------|
| MAEU2602SHA001 | Maersk Line | Maersk Salalah | V.2603E | Shanghai (SHA) | Melbourne (MEL) | 28 Feb 2026 | 01 Mar 2026 | 12 Mar 2026 | In Transit |
| COSCO2603MEL02 | COSCO | — | — | Shanghai | Melbourne | — | — | — | Created |
| SITC2604SHA07 | SITC | — | — | Shanghai | Perth | 31 Oct 2025 | 31 Oct 2025 | 09 Dec 2025 | Delivered |

**Shipments (updated with master_bill_id):**
| PO # | HBL # | MBL FK | Container | Status | Phase |
|------|-------|--------|-----------|--------|-------|
| LOV-2024-0847 | DSVSHA240201 | MAEU2602SHA001 | TCLU1234567 | In Transit | In Transit |
| LOV-2024-0923 | DSVSHA240215 | MAEU2602SHA001 | MSKU9876543 | Booked | Origin |
| LOV-2024-1102 | YUSSHA240301 | COSCO2603MEL02 | CMAU5551234 | Booked | Origin |
| LOV-2024-1205 | SEKSHA240310 | SITC2604SHA07 | HLXU7778899 | Delivered | Final Mile |

**Additional HBLs for MBL hierarchy demo:**
| PO # | HBL # | MBL FK | Containers | Status | At Risk |
|------|-------|--------|------------|--------|---------|
| LOV-2026-0041 | DSVSHA202600123 | MAEU2602SHA001 | MSKU7234561, TCLU8891234 | In Transit | No |
| LOV-2026-0042 | DSVSHA202600124 | MAEU2602SHA001 | MSKU6678901, MSKU6678902 | In Transit | Yes |
| LOV-2026-0043 | SEKSHA202600095 | MAEU2602SHA001 | TGHU4512890 | In Transit | No |

**Container milestone dates** (for container detail demo):
| Container # | Type | Empty Pickup | Loading | Gate-In | Seal # |
|-------------|------|-------------|---------|---------|--------|
| MSKU7234561 | 40HC | 24 Feb 2026 | 25 Feb 2026 | 26 Feb 2026 | SL-89012 |
| TCLU8891234 | 40HC | 24 Feb 2026 | 25 Feb 2026 | 26 Feb 2026 | SL-89013 |
| MSKU6678901 | 20GP | 25 Feb 2026 | 26 Feb 2026 | 27 Feb 2026 | SL-89014 |
| MSKU6678902 | 40HC | 25 Feb 2026 | 26 Feb 2026 | 27 Feb 2026 | SL-89015 |
| TGHU4512890 | 40HC | 23 Feb 2026 | 24 Feb 2026 | 25 Feb 2026 | SL-89016 |

#### Task 8.2: End-to-End Verification
**Action:**
Run full verification across all 5 screens:

**Screen 1 (List + Search):**
- [ ] MBL column shows purple text for linked shipments
- [ ] MBL column shows "—" for unlinked
- [ ] Global search returns results with entity badges
- [ ] Clicking MBL search result → MBL detail page
- [ ] Clicking HBL search result → HBL detail page
- [ ] Clicking Container search result → Container detail page

**Screen 2 (MBL Detail):**
- [ ] MBL header shows carrier, vessel, counts
- [ ] Vessel timeline shows ETD/ATD/ETA/ATA milestones
- [ ] Linked HBLs section shows 3 HBLs with correct data
- [ ] At-risk HBL (DSVSHA202600124) has red background
- [ ] Containers table shows 5 containers
- [ ] All navigation links work

**Screen 3 (HBL Detail):**
- [ ] PARENT MBL field shows in metadata (purple, clickable)
- [ ] Breadcrumb includes MBL when linked
- [ ] "Inherited from MBL" note appears under In Transit milestones
- [ ] Existing Timeline/ETA History/Audit Log tabs unaffected

**Screen 4 (Container Detail):**
- [ ] Physical milestones show container-level dates
- [ ] Inherited milestones show MBL dates in purple
- [ ] Parent HBL and MBL links navigate correctly
- [ ] ETA history table renders properly
- [ ] Full breadcrumb path: Home > Org > Shipments > MBL > HBL > Container

**Screen 5 (LSP View):**
- [ ] "FULL EDIT ACCESS" badge (green, not read-only)
- [ ] MBL-grouped cards with edit buttons
- [ ] Horizontal milestone progress bars per HBL
- [ ] At-risk highlighting (red bg + red dots)
- [ ] Upload zone with updated messaging

**Cross-cutting:**
- [ ] `pnpm typecheck` — zero errors
- [ ] `pnpm lint:fix` — zero warnings
- [ ] All existing shipment functionality unaffected (no regressions)
- [ ] Both LSP and Customer portals render correctly
- [ ] Dark theme renders properly (no hardcoded colors)

**Done:** R1 Hierarchy Drill-Down fully implemented and verified

**Git:**
```bash
git add . && git commit -m "feat(r1): add seed data + integration verification for hierarchy drill-down"
git push origin feat/r1-hierarchy-drilldown
```

---

## WHAT'S NOT IN SCOPE FOR R1 (deferred)

- R2: Document Management — wireframe separately after R1 implementation
- R4: Configurable Notifications — depends on email infra KT from Sanjeev
- Email processing card — already shows "Coming Soon", no change
- Template upload enhancement for MBL-level imports — Phase 2 consideration
- Cardinality scenario D (1 PO → multiple containers across multiple HBLs) — edge case, handle in R1-05 if time permits

---

## VERIFICATION CHECKLIST (/gsd:verify)

- [ ] `pnpm typecheck` — zero errors
- [ ] `pnpm lint:fix` — zero warnings
- [ ] All migrations applied cleanly
- [ ] Types regenerated (`pnpm supabase:web:typegen`)
- [ ] Screen 1: Shipment list + MBL column + global search working
- [ ] Screen 2: MBL detail page loads with vessel timeline + linked entities
- [ ] Screen 3: HBL detail shows parent MBL link + inheritance note
- [ ] Screen 4: Container detail page with physical + inherited milestones
- [ ] Screen 5: LSP hierarchy view with full edit access
- [ ] All navigation links (MBL ↔ HBL ↔ Container) work bidirectionally
- [ ] At-risk highlighting consistent across all screens
- [ ] Seed data matches wireframe exactly
- [ ] No regressions on existing shipment module functionality
- [ ] Both LSP and Customer portals render correctly
- [ ] Dark theme renders properly
- [ ] All commits clean on `feat/r1-hierarchy-drilldown`
