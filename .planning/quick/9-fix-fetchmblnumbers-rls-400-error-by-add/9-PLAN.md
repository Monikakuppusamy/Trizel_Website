---
phase: quick
plan: 9
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
autonomous: true
requirements: []
must_haves:
  truths:
    - "fetchMblNumbers query includes account_id filter to avoid RLS 400 error"
    - "Both call sites in getShipmentListData pass accountId to fetchMblNumbers"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts"
      provides: "Fixed fetchMblNumbers with account_id scoping"
      contains: ".eq('account_id', accountId)"
  key_links:
    - from: "getShipmentListData"
      to: "fetchMblNumbers"
      via: "accountId parameter passthrough"
      pattern: "fetchMblNumbers\\(client,.*accountId"
---

<objective>
Fix the 400 error on fetchMblNumbers() by adding account_id scoping to the master_bills query.

Purpose: The batch query to master_bills triggers a PostgREST-layer RLS evaluation error because the RLS policy uses app_permissions which PostgREST cannot evaluate inline. Adding `.eq('account_id', accountId)` allows the simpler account_id-based RLS path to satisfy the policy.

Output: Updated shipment-queries.ts with accountId parameter on fetchMblNumbers and both call sites updated.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
</context>

<tasks>

<task type="auto">
  <name>Task 1: Add accountId parameter to fetchMblNumbers and update call sites</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts</files>
  <action>
1. Update the `fetchMblNumbers` function signature (line 70-73) to accept a third parameter `accountId: string`:
   ```
   async function fetchMblNumbers(
     client: ReturnType<typeof getSupabaseServerClient>,
     shipments: Array<{ master_bill_id: string | null }>,
     accountId: string,
   ): Promise<Map<string, string>>
   ```

2. Add `.eq('account_id', accountId)` to the master_bills query chain (line 76):
   ```
   const { data: mblData } = await client
     .from('master_bills')
     .select('id, mbl_number')
     .eq('account_id', accountId)
     .in('id', mblIds);
   ```

3. Update call site 1 (line 234, fast path):
   ```
   const mblMap = await fetchMblNumbers(client, data ?? [], accountId);
   ```

4. Update call site 2 (line 264, buffer filter path):
   ```
   const mblMap = await fetchMblNumbers(client, data ?? [], accountId);
   ```

Both call sites are inside `getShipmentListData(accountId, filters)` so `accountId` is already in scope.
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm typecheck 2>&1 | head -30</automated>
  </verify>
  <done>fetchMblNumbers accepts accountId, queries master_bills with account_id filter, both call sites pass accountId. TypeScript compiles without errors.</done>
</task>

</tasks>

<verification>
- `pnpm typecheck` passes with no errors in shipment-queries.ts
- The master_bills query includes `.eq('account_id', accountId)` ensuring RLS evaluates via the simpler account_id path
</verification>

<success_criteria>
- fetchMblNumbers has accountId as third parameter
- master_bills query chain includes .eq('account_id', accountId)
- Both call sites (fast path line ~234, buffer path line ~264) pass accountId
- TypeScript compiles cleanly
</success_criteria>

<output>
After completion, create `.planning/quick/9-fix-fetchmblnumbers-rls-400-error-by-add/9-SUMMARY.md`
</output>
