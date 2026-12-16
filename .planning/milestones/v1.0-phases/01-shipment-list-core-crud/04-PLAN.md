---
phase: 01-shipment-list-core-crud
plan: 04
type: execute
wave: 3
depends_on:
  - 01-PLAN
  - 02-PLAN
  - 03-PLAN
files_modified:
  - apps/web/app/home/[account]/shipments/page.tsx
  - apps/web/config/team-account-navigation.config.tsx
autonomous: false
requirements:
  - CORE-01  # KPI cards
  - CORE-02  # Phase tabs
  - CORE-03  # Search
  # NOTE: CORE-04 (create), CORE-05 (edit), CORE-06 (duplicate PO), CORE-07 (future date) are deferred to Phase 3+

must_haves:
  truths:
    - ShipmentsPage server component fetches account info and initial shipment data, passes to ShipmentDashboard
    - Page renders correct page header with account slug
    - Shipments nav item added to team sidebar navigation
    - ShipmentDashboard receives initialData, accountId, accountType, accountSlug
    - On first load page renders KPI cards with real data (not empty/skeleton state)
  artifacts:
    - apps/web/app/home/[account]/shipments/page.tsx (updated from stub)
    - apps/web/config/team-account-navigation.config.tsx (Shipments nav item added)
  key_links:
    - page.tsx calls getShipmentListData with default filters (tab='all', page=1, pageSize=50, search='')
    - page.tsx reads account_type from accounts table to pass accountType to ShipmentDashboard
---

<objective>
Wire the server page and navigation so the shipment list is accessible from the team sidebar.

Purpose: This plan converts the stub page.tsx into a working server component that fetches initial data and boots the ShipmentDashboard, and adds the Shipments route to navigation.
Output: A navigable, data-populated shipment list page.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/phases/01-shipment-list-core-crud/01-CONTEXT.md
@.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-01-SUMMARY.md
@.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-02-SUMMARY.md
@.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-03-SUMMARY.md

Current stub page.tsx:
```tsx
// apps/web/app/home/[account]/shipments/page.tsx (current stub — replace entirely)
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
// ... placeholder content
```

Current navigation (team-account-navigation.config.tsx) has: Dashboard, Invoice Management, Rate Cards.
Need to add: Shipments (with Ship icon from lucide-react), path `/home/${account}/shipments`.
</context>

<tasks>

<task type="auto">
  <name>Task 1: Update ShipmentsPage server component</name>
  <files>apps/web/app/home/[account]/shipments/page.tsx</files>
  <action>
Replace the entire stub content of `apps/web/app/home/[account]/shipments/page.tsx` with:

```tsx
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { ShipmentDashboard } from './_components/shipment-dashboard';
import { getShipmentListData } from './_lib/server/shipment-queries';

interface ShipmentsPageProps {
  params: Promise<{ account: string }>;
}

async function ShipmentsPage({ params }: ShipmentsPageProps) {
  const { account: accountSlug } = await params;
  const client = getSupabaseServerClient();

  // Fetch account info (id, account_type)
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  // Fetch initial shipment data server-side (default: all tab, page 1, no filters)
  const initialData = await getShipmentListData(account.id, {
    tab: 'all',
    search: '',
    page: 1,
    pageSize: 50,
  });

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Shipments"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <ShipmentDashboard
          accountId={account.id}
          accountSlug={accountSlug}
          accountType={(account.account_type as 'lsp' | 'shipper') ?? 'shipper'}
          initialData={initialData}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return {
    title: 'Shipments',
    description: 'Track and manage active ocean freight shipments',
  };
}

export default withI18n(ShipmentsPage);
```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipments/page|error TS" | head -20</automated>
  </verify>
  <done>
    - page.tsx fetches account and initial shipment data server-side
    - Passes correct props to ShipmentDashboard
    - Compiles without TypeScript errors
    - generateMetadata exported for SEO
  </done>
</task>

<task type="auto">
  <name>Task 2: Add Shipments to team sidebar navigation</name>
  <files>apps/web/config/team-account-navigation.config.tsx</files>
  <action>
Open `apps/web/config/team-account-navigation.config.tsx` and add a Shipments nav item.

Current imports include `{ CreditCard, LayoutDashboard, Settings, Users, FileText, DollarSign }` from lucide-react.

1. Add `Ship` to the lucide-react import:
   ```typescript
   import { CreditCard, LayoutDashboard, Settings, Users, FileText, DollarSign, Ship } from 'lucide-react';
   ```

2. In the `children` array of the `'common:routes.application'` group, add after the Rate Cards entry:
   ```typescript
   {
     label: 'Shipments',
     path: `/home/${account}/shipments`,
     Icon: <Ship className={iconClasses} />,
   },
   ```

The final `getRoutes` application children section should read:
```typescript
children: [
  {
    label: 'common:routes.dashboard',
    path: pathsConfig.app.accountHome.replace('[account]', account),
    Icon: <LayoutDashboard className={iconClasses} />,
    end: true,
  },
  {
    label: 'Invoice Management',
    path: `/home/${account}/invoices`,
    Icon: <FileText className={iconClasses} />,
  },
  {
    label: 'Rate Cards',
    path: `/home/${account}/rate-cards`,
    Icon: <DollarSign className={iconClasses} />,
  },
  {
    label: 'Shipments',
    path: `/home/${account}/shipments`,
    Icon: <Ship className={iconClasses} />,
  },
],
```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "navigation.config|error TS" | head -20</automated>
  </verify>
  <done>
    - Ship icon imported from lucide-react
    - Shipments nav item added after Rate Cards in application group
    - Navigation config compiles without TypeScript errors
  </done>
</task>

<task type="checkpoint:human-verify">
  <name>Task 3: Visual and functional verification of shipment list page</name>
  <files></files>
  <action>
Start the dev server with `pnpm --filter web dev` and navigate to `/home/[your-account]/shipments`.

Verify all of the following:

**KPI Cards:**
- [ ] 4 cards visible in a horizontal row: Total Active, At Risk, Avg Origin Days, On-Time %
- [ ] Cards show real counts (or '—' if no data) — not hard-coded placeholders
- [ ] Cards are not clickable

**Phase Tabs:**
- [ ] Tabs visible: All Shipments | At Risk | Origin | In Transit | Final Mile
- [ ] Clicking a tab updates the table content (loading state shown, then results)
- [ ] Default tab on load: All Shipments

**Search:**
- [ ] Search bar visible, accepts text input
- [ ] Typing text triggers search after ~300ms pause
- [ ] Clearing search (X button) restores full results
- [ ] "No results" empty state appears with typed search term when no match

**Filter Panel:**
- [ ] "Filters" button opens filter panel
- [ ] Filter panel has: ETA From, ETA To, Destination, Buffer Status
- [ ] "Clear all" appears when any filter active

**Table:**
- [ ] 9 columns: PO #, Shipment #, Container, Vessel, Destination, Phase, ETA, Target, Buffer
- [ ] Buffer column color-coded: red/amber/green (or grey if no target date)
- [ ] Row click (if shipments exist) navigates to /home/[account]/shipments/[id] (404 expected — Phase 2 builds detail page)

**LSP Portal (if testing with an LSP account):**
- [ ] Two "Coming soon" cards visible above the table: Template Upload and Email Processing
- [ ] Cards are visually disabled (opacity-60)

**Export button:**
- [ ] "Export All" button visible with "Coming soon" badge
- [ ] Button is disabled (cannot click)

**Navigation:**
- [ ] "Shipments" item visible in team sidebar with ship icon
- [ ] Clicking sidebar item navigates to the page
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep "error TS" | wc -l</automated>
  </verify>
  <done>
    - All checklist items confirmed by user
    - Zero TypeScript errors confirmed
    - Phase 1 shipment list is navigable and functional
  </done>
</task>

</tasks>

<verification>
1. `pnpm --filter web typecheck` — zero errors
2. Human checkpoint confirms all visual/functional criteria
3. Sidebar navigation shows Shipments with Ship icon
</verification>

<success_criteria>
- /home/[account]/shipments renders KPI cards, tabs, search, filter panel, and table
- Initial data loads server-side (no flash of empty state on first render)
- Navigation sidebar has Shipments item accessible from all team account pages
- All Phase 1 success criteria from ROADMAP.md are satisfied:
  1. KPI cards show total, at-risk, and computed metrics — update on tab/filter changes
  2. Tab switching filters the table to correct phase/status
  3. Search across PO#, shipment#, container# works with 300ms debounce
</success_criteria>

<output>
After completion, create `.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-04-SUMMARY.md` with:
- Files updated
- Human verification outcome (pass/fail each item)
- Any issues found and resolved
- Final TypeScript error count
</output>
