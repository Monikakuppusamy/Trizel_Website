---
phase: quick-1-fix-server-client-boundary
plan: 1
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
  - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
autonomous: true
requirements: [BUG-FIX-01]

must_haves:
  truths:
    - "shipment-table.tsx (use client) imports NO runtime values from server/ folder"
    - "getBufferStatus and computeBufferDays are accessible to both server and client code"
    - "shipment-queries.ts continues to use computeBufferDays and getBufferStatus internally"
    - "Next.js dev server compiles without server-only boundary errors"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts"
      provides: "Pure utility functions safe for client and server"
      exports: ["computeBufferDays", "getBufferStatus"]
    - path: "apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts"
      provides: "Server-only query functions importing utils from sibling file"
      contains: "import { computeBufferDays, getBufferStatus } from '../shipment-utils'"
    - path: "apps/web/app/home/[account]/shipments/_components/shipment-table.tsx"
      provides: "Client component with clean import"
      contains: "import { getBufferStatus } from '../_lib/shipment-utils'"
  key_links:
    - from: "shipment-table.tsx"
      to: "shipment-utils.ts"
      via: "runtime import (not server/)"
      pattern: "from '../_lib/shipment-utils'"
    - from: "shipment-queries.ts"
      to: "shipment-utils.ts"
      via: "import replacing inline definitions"
      pattern: "from '../shipment-utils'"
---

<objective>
Fix the Next.js server/client boundary violation that causes a 500 error on `/home/[account]/shipments`.

The root cause: `shipment-table.tsx` (`'use client'`) imports `getBufferStatus` as a runtime value from `shipment-queries.ts`, which itself imports `getSupabaseServerClient` from `@kit/supabase/server-client` (server-only). This pulls the entire server module into the client bundle.

Fix: Extract the two pure utility functions (`computeBufferDays`, `getBufferStatus`) into a new `shipment-utils.ts` file outside the `server/` folder. Update imports in both `shipment-queries.ts` and `shipment-table.tsx`.

Purpose: Restore the shipments page to a working state without 500 errors.
Output: Three files modified/created — the shipments page renders correctly.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/GSD_Fix_ServerClientBoundary.md

<interfaces>
<!-- Current broken import in shipment-table.tsx (line 16): -->
import { getBufferStatus } from '../_lib/server/shipment-queries';
<!-- shipment-queries.ts line 1 (server-only dep that leaks to client): -->
import { getSupabaseServerClient } from '@kit/supabase/server-client';

<!-- Functions to extract from shipment-queries.ts (lines 65-84): -->
export function computeBufferDays(targetDate: string | null): number | null
export function getBufferStatus(bufferDays: number | null): 'red' | 'amber' | 'green' | null

<!-- Internal usages in shipment-queries.ts that must be preserved: -->
buffer_days: computeBufferDays(s.target_delivery_date),  // lines 250, 273
getBufferStatus(item.buffer_days) === bufferStatus,       // line 278
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create shipment-utils.ts with pure utility functions</name>
  <files>apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts</files>
  <action>
Create a new file at `apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts` (NOT inside `server/` subdirectory). This file must have NO server-only imports — it is safe for both server and client components.

Content:

```typescript
// shipment-utils.ts
// Pure utility functions — safe for both server and client components.
// NO server-only imports allowed in this file.

/**
 * Compute buffer days: days between target_delivery_date and today.
 * Positive = target is in the future (buffer remaining).
 * Negative = target has already passed.
 */
export function computeBufferDays(targetDate: string | null): number | null {
  if (!targetDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(targetDate);
  const diffMs = target.getTime() - today.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Classify buffer days into a colour status for the Buffer column.
 * Red <= 7 days, Amber 8-14 days, Green 15+ days.
 */
export function getBufferStatus(bufferDays: number | null): 'red' | 'amber' | 'green' | null {
  if (bufferDays === null) return null;
  if (bufferDays <= 7) return 'red';
  if (bufferDays <= 14) return 'amber';
  return 'green';
}
```
  </action>
  <verify>File exists at the correct path and contains both exported functions with no imports at the top of the file.</verify>
  <done>shipment-utils.ts exists with computeBufferDays and getBufferStatus exported, zero imports.</done>
</task>

<task type="auto">
  <name>Task 2: Update shipment-queries.ts and shipment-table.tsx imports</name>
  <files>
    apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
  </files>
  <action>
**In `shipment-queries.ts`:**

1. Add this import near the top of the file (after the existing imports):
   ```typescript
   import { computeBufferDays, getBufferStatus } from '../shipment-utils';
   ```

2. Delete the inline function definitions for `computeBufferDays` (lines ~65-72) and `getBufferStatus` (lines ~74-84), including their JSDoc comments. The functions are now imported from `shipment-utils.ts` — do NOT keep duplicates. The internal usages at lines ~250, ~273, and ~278 remain unchanged (they call the same function names, now imported).

**In `shipment-table.tsx`:**

Replace line 16:
```typescript
import { getBufferStatus } from '../_lib/server/shipment-queries';
```
With:
```typescript
import { getBufferStatus } from '../_lib/shipment-utils';
```

The `import type { ShipmentListItem }` on line 15 stays unchanged — type-only imports from server files are safe (they are erased at compile time and do not pull in runtime server code).
  </action>
  <verify>
Run: `pnpm --filter web typecheck 2>&1 | head -30`
Expected: no TypeScript errors in the shipments module files.
Also confirm: `grep "getBufferStatus\|computeBufferDays" apps/web/app/home/\[account\]/shipments/_components/shipment-table.tsx` shows `../\_lib/shipment-utils` (not `server/`).
  </verify>
  <done>
- shipment-table.tsx imports getBufferStatus from `../\_lib/shipment-utils` (not from server/)
- shipment-queries.ts imports computeBufferDays and getBufferStatus from `../shipment-utils`
- No duplicate function definitions remain in shipment-queries.ts
- TypeScript compiles without errors in these files
  </done>
</task>

</tasks>

<verification>
After both tasks complete:
1. `pnpm --filter web typecheck` — passes with no errors in shipments files
2. `grep -r "from.*server/shipment-queries" apps/web/app/home/\[account\]/shipments/_components/` — returns no matches (confirms the bad import is gone)
3. Navigate to `http://localhost:3000/home/acme-logistics/shipments` — page renders (empty state is fine, no 500 error)
</verification>

<success_criteria>
- shipment-table.tsx contains zero runtime imports from any file in `_lib/server/`
- shipment-utils.ts exists with both utility functions and zero imports
- shipment-queries.ts successfully imports from `../shipment-utils` and removes inline duplicates
- No Next.js server-only boundary errors in the browser or terminal
</success_criteria>

<output>
After completion, create `.planning/quick/1-fix-server-client-boundary-bug-move-getb/1-SUMMARY.md` with what was done, files changed, and verification results.
</output>
