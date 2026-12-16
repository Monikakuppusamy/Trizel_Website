---
phase: 01-shipment-list-core-crud
plan: 04
subsystem: ui
tags: [next.js, supabase, react, navigation, server-component]

# Dependency graph
requires:
  - phase: 01-shipment-list-core-crud
    provides: ShipmentDashboard, getShipmentListData, all shipment components (Plans 01-03)
provides:
  - Navigable shipment list page wired to real server-side data
  - Shipments item in team sidebar navigation with Ship icon
  - ShipmentsPage server component fetching account info and initial data
affects:
  - Phase 2 (shipment detail page) — page.tsx will add [id] child route
  - Phase 3 (data ingestion) — page serves as landing after upload

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Server component fetches account by slug + initial list data, passes as props to client orchestrator
    - Navigation config extended with lucide-react Ship icon

key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/page.tsx
    - apps/web/config/team-account-navigation.config.tsx

key-decisions:
  - "page.tsx queries accounts table directly by slug (not via workspace loader) to stay lightweight and avoid redundant fetches"
  - "generateMetadata exported as async function for SEO title/description"
  - "accountType cast with fallback to 'shipper' if account_type is null (defensive default)"

patterns-established:
  - "ShipmentsPage pattern: server component fetches account + initialData, client dashboard handles all interactivity"

requirements-completed: [CORE-01, CORE-02, CORE-03]

# Metrics
duration: 2min
completed: 2026-02-25
---

# Phase 1 Plan 04: Shipment Page Wire-Up & Navigation Summary

**Server component page.tsx wired to Supabase account lookup and initial shipment data fetch, with Ship icon Shipments entry added to team sidebar navigation**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-25T22:59:23Z
- **Completed:** 2026-02-25T23:00:38Z
- **Tasks:** 2 automated (Task 3 pending human verification)
- **Files modified:** 2

## Accomplishments
- ShipmentsPage server component replaces stub: fetches account by slug, gets initial list data server-side
- Initial KPI + shipment data available on first render (no flash of empty state)
- Shipments nav item with Ship icon added after Rate Cards in team sidebar

## Task Commits

Each task was committed atomically:

1. **Task 1: Update ShipmentsPage server component** - `91e5c1e0` (feat)
2. **Task 2: Add Shipments to team sidebar navigation** - `e51c6ff7` (feat)
3. **Task 3: Visual and functional verification** - pending-verification (checkpoint:human-verify)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/page.tsx` - Full server component: account lookup, initial data fetch, renders ShipmentDashboard with props
- `apps/web/config/team-account-navigation.config.tsx` - Ship icon imported, Shipments nav item added

## Decisions Made
- page.tsx queries accounts table directly by slug rather than reusing the workspace loader — keeps the page simple and avoids loading the full workspace context just for account_type
- generateMetadata is async for consistency with Next.js patterns; returns static strings (no i18n lookup needed for a feature page title)
- accountType cast includes `?? 'shipper'` fallback for accounts where account_type may be null

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. Pre-existing TypeScript errors in unrelated files (vendor-onboarding, pricing components) were observed but are out of scope — zero errors in shipments/ files.

## Human Verification Checkpoint (Task 3 — Pending)

Task 3 is a `checkpoint:human-verify` that requires the developer to:

1. Start dev server: `pnpm --filter web dev`
2. Navigate to `/home/[your-account]/shipments`
3. Verify the following checklist:

**KPI Cards:**
- [ ] 4 cards visible: Total Active, At Risk, Avg Origin Days, On-Time %
- [ ] Cards show real counts (or '—' if no data)
- [ ] Cards are not clickable

**Phase Tabs:**
- [ ] Tabs: All Shipments | At Risk | Origin | In Transit | Final Mile
- [ ] Clicking a tab updates table content
- [ ] Default tab: All Shipments

**Search:**
- [ ] Search bar visible, accepts text input
- [ ] Typing triggers search after ~300ms
- [ ] Clearing search (X) restores full results
- [ ] "No results" empty state when no match

**Filter Panel:**
- [ ] "Filters" button opens filter panel
- [ ] Filter panel has: ETA From, ETA To, Destination, Buffer Status
- [ ] "Clear all" appears when filter active

**Table:**
- [ ] 9 columns: PO #, Shipment #, Container, Vessel, Destination, Phase, ETA, Target, Buffer
- [ ] Buffer column color-coded: red/amber/green (or grey if no target date)
- [ ] Row click navigates to /home/[account]/shipments/[id]

**LSP Portal (if testing with LSP account):**
- [ ] Two "Coming soon" cards above table: Template Upload and Email Processing
- [ ] Cards visually disabled (opacity-60)

**Export button:**
- [ ] "Export All" button visible with "Coming soon" badge
- [ ] Button is disabled

**Navigation:**
- [ ] "Shipments" in team sidebar with ship icon
- [ ] Clicking sidebar item navigates to the page

## Next Phase Readiness
- Phase 1 shipment list is complete and navigable — all components, queries, and page wiring done
- Phase 2 can add `/home/[account]/shipments/[id]` detail page — the row click navigation is already wired
- Zero TypeScript errors in shipments/ files

---
*Phase: 01-shipment-list-core-crud*
*Completed: 2026-02-25*
