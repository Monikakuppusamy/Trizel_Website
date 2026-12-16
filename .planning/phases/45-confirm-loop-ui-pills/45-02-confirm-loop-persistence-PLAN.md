---
phase: 45-confirm-loop-ui-pills
plan: 02
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
autonomous: true
requirements: [POOPT-PILL-01, POOPT-PILL-02, POOPT-PILL-03, POOPT-PILL-04, POOPT-PILL-05]

must_haves:
  truths:
    - "After confirming an upload with a blank-PO row, a new shipment row exists with po_number IS NULL and po_link_status = 'no_po'"
    - "After confirming an upload with a non-existent PO (e.g. 'LOV-999'), a new shipment row exists with po_number IS NULL, po_link_status = 'unmatched', and raw_po_reference = 'LOV-999'"
    - "When Phase 44 dedup populated row.shipmentId, the existing shipment is UPDATEd (not duplicated) with po_number=NULL, po_link_status, and raw_po_reference threaded through"
    - "Matched/'create'/'update' branches do NOT explicitly set po_link_status — they continue calling createShipment unmodified (success criterion #5)"
    - "totalCreatedCount and totalUpdatedCount increment correctly for the new branch; updatedShipmentIds receives the new/affected id"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts"
      provides: "confirmTemplateImport with new persistence branch for status='no_po'|'unmatched'"
      contains: "row.status === 'no_po' || row.status === 'unmatched'"
    - path: "apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts"
      provides: "Vitest tests N..R covering insert, update, and matched-row regression (D-18)"
      contains: "no_po"
  key_links:
    - from: "upload-actions.ts confirm branch"
      to: "client.from('shipments').insert"
      via: "Direct insert with account_id, po_number=null, po_link_status, raw_po_reference"
      pattern: "po_link_status: row\\.status"
    - from: "upload-actions.ts confirm branch"
      to: "client.from('shipments').update"
      via: ".update(...).eq('id', row.shipmentId).eq('account_id', accountId)"
      pattern: "\\.eq\\('account_id', accountId\\)"
---

<objective>
Extend `confirmTemplateImport` in `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` to persist rows whose parser status is `'no_po'` or `'unmatched'` (currently a placeholder `continue`) — covering both the insert path (new shipment) and the update path (Phase 44 dedup hit on `shipment_number`). Add Vitest coverage that asserts the exact insert/update payloads (D-18).

Purpose: Without this branch, the UI work in Plan 45-03 has no DB rows to render pills against. The 5 ROADMAP success criteria all begin with "After confirming an upload..." — this plan creates that DB state.

Output:
- Modified `upload-actions.ts` with the new persistence branch (D-04, D-05, D-06).
- Extended test mock harness (capture insert/update payloads + support `.select('id').single()` chain).
- 5 new Vitest cases (Tests N–R) appended to `upload-actions.po-optional.test.ts`.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md
@.planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md
@.planning/phases/44-upload-parser-notification-service/44-05-SUMMARY.md
@apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
@apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts

<interfaces>
<!-- The `'matched'`/`'create'`/`'update'` branches in upload-actions.ts (lines ~840–1028) are the in-file analog. The new branch goes BEFORE them (D-04). -->

Existing placeholder to replace (lines ~826–836):
```ts
if (row.status === 'no_po' || row.status === 'unmatched') {
  logger.info(
    { ...ctx, poNumber: row.poNumber, status: row.status },
    'Phase 45 will implement the upsert path; row counted but not persisted.',
  );
  continue;
}
```

Phase 43 schema (relied on):
- `shipments.po_number` is nullable.
- `shipments.po_link_status` is `shipment_po_link_status` enum, NOT NULL, DEFAULT 'matched'.
- `shipments.raw_po_reference` is text, nullable.
- Auto-link trigger has `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard (Phase 43 D-04).

Phase 44 row shape (parser output):
- `row.status: 'matched' | 'create' | 'update' | 'unmatched' | 'no_po' | 'error'`
- `row.shipmentId: string | undefined` (set by Phase 44 dedup on `shipment_number`)
- `row.poNumber: string | null`
- `row.rawPoReference: string | null` (verbatim from CSV)
- `row.createFields: Record<string, string | null | undefined>` (milestone fields keyed by `TEMPLATE_COLUMNS[].key`)
- `row.orderPlacementDate: string | undefined`
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Implement no_po/unmatched persistence branch in confirmTemplateImport</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts</files>
  <read_first>
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (read lines 765–1030 — confirmTemplateImport declaration through the `'create'` and `'update'` branches; this is the file being modified and the in-file analog)
    - .planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md (D-04, D-05, D-06, D-07, D-08, D-09)
    - .planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md (upload-actions.ts confirm-loop section, lines 105–209)
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts:95–140 (createShipment helper — for reference only; do NOT call from new branch)
  </read_first>
  <behavior>
    - Test N (insert no_po): builds row with status='no_po', no shipmentId → `client.from('shipments').insert` called with `{ account_id, po_number: null, po_link_status: 'no_po', raw_po_reference: null }`; result.createdCount === 1.
    - Test O (insert unmatched): row with status='unmatched', poNumber='LOV-999', rawPoReference='LOV-999' → insert called with `{ po_number: null, po_link_status: 'unmatched', raw_po_reference: 'LOV-999' }`.
    - Test P (update no_po): row with status='no_po', shipmentId set → update called with `{ po_number: null, po_link_status: 'no_po', raw_po_reference: null }` chained with `.eq('id', shipmentId).eq('account_id', accountId)`; result.updatedCount === 1.
    - Test Q (update unmatched): row with status='unmatched', shipmentId set, rawPoReference='LOV-999' → update called with `{ po_link_status: 'unmatched', raw_po_reference: 'LOV-999' }`.
    - Test R (regression): matched/create row → existing createShipment call signature unchanged (no explicit po_link_status passed).
  </behavior>
  <action>
    REPLACE the existing placeholder block in `confirmTemplateImport` (lines ~826–836) with the persistence branch below. Keep the new branch BEFORE the existing `'create'` and `'update'` branches (D-04). Do NOT modify the `'matched'`/`'create'`/`'update'` branches (D-07 — they rely on the Phase 43 enum DEFAULT 'matched').

    The branch performs INSERT when `row.shipmentId` is unset and UPDATE when it is set (per D-05 / D-06). Both code paths use direct Supabase `client.from('shipments')` calls (NOT `createShipment` — D-05 explicit) and do NOT call `recalculateShipmentRisk`, do NOT upsert `po_shipment_links`, and do NOT write a separate audit-log row (D-08 — inherits whatever the existing `'create'`/`'update'` branches inherit from DB triggers).

    Replacement code (mirror existing branches' style; reuse `ctx`, `logger`, `client`, `accountId`, `user`, `todayIso`, `TEMPLATE_COLUMNS`, `totalCreatedCount`, `totalUpdatedCount`, `updatedShipmentIds` from the surrounding scope):

    ```ts
    if (row.status === 'no_po' || row.status === 'unmatched') {
      // Build milestone fields from createFields, skipping po_number (handled explicitly).
      const cf = row.createFields ?? {};
      const milestoneFields: Record<string, string | null> = {};
      for (const col of TEMPLATE_COLUMNS) {
        if (col.key === 'po_number') continue;
        const v = cf[col.key];
        if (v !== undefined && v !== null) {
          milestoneFields[col.key] = v;
        }
      }

      // D-06: UPDATE path when Phase 44 dedup populated row.shipmentId.
      if (row.shipmentId) {
        const { error: updateError } = await client
          .from('shipments')
          .update({
            po_number: null,
            po_link_status: row.status,
            raw_po_reference: row.rawPoReference ?? null,
            updated_by: user.id,
            ...milestoneFields,
          })
          .eq('id', row.shipmentId)
          .eq('account_id', accountId);

        if (updateError) {
          logger.error(
            { ...ctx, shipmentId: row.shipmentId, status: row.status, error: updateError },
            'Failed to update no_po/unmatched shipment',
          );
          continue;
        }

        totalUpdatedCount += 1;
        updatedShipmentIds.push(row.shipmentId);
        continue;
      }

      // D-05: INSERT path when no shipmentId (new shipment).
      const { data: inserted, error: insertError } = await client
        .from('shipments')
        .insert({
          account_id: accountId,
          po_number: null,
          po_link_status: row.status,
          raw_po_reference: row.rawPoReference ?? null,
          order_placement_date: row.orderPlacementDate ?? todayIso,
          status: 'created',
          phase: 'origin',
          is_at_risk: false,
          created_by: user.id,
          updated_by: user.id,
          ...milestoneFields,
        })
        .select('id')
        .single();

      if (insertError || !inserted) {
        logger.error(
          { ...ctx, status: row.status, error: insertError },
          'Failed to insert no_po/unmatched shipment',
        );
        continue;
      }

      totalCreatedCount += 1;
      updatedShipmentIds.push(inserted.id);
      continue;
    }
    ```

    Notes:
    - `TEMPLATE_COLUMNS` and `todayIso` are already in scope per the existing `'create'` branch (PATTERNS lines 121–131); confirm by reading lines 862–869 of the same file.
    - If `row.orderPlacementDate` field name in the runtime row shape differs (e.g., `row.createFields.order_placement_date`), match the field accessor used by the existing `'create'` branch verbatim.
    - The branch must include both `.eq('id', row.shipmentId)` AND `.eq('account_id', accountId)` (D-06) — RLS scoping is required for defense in depth even though `enhanceAction` already authorizes the caller.
    - Do NOT introduce `try`/`catch`; follow the file convention of `{ data, error }` destructure + `logger.error` + `continue`.
    - Do NOT relabel any other branches. Do NOT touch the notifier — Phase 44 D-09 already wired `notifyUploadOutcome`.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck 2>&1 | grep -E "upload-actions\\.ts" | grep -v "Phase 43" || echo "no new typecheck errors"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "row.status === 'no_po' || row.status === 'unmatched'" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` returns `1`.
    - `grep -c "po_link_status: row.status" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` returns `2` (insert + update).
    - `grep -c "raw_po_reference: row.rawPoReference" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` returns `2`.
    - `grep -c "po_number: null" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` returns at least `2` (one in insert payload, one in update payload).
    - `grep -c "Phase 45 will implement" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` returns `0` (placeholder removed).
    - `grep -c "\\.eq('account_id', accountId)" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts | head -1` confirms the update path includes the account_id scope filter (count ≥ existing count + 1).
    - The `'create'`/`'update'`/`'matched'` branches still do NOT contain the literal `po_link_status:` (D-07 — verify with `grep -B2 -A2 "createShipment" apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts | grep -c "po_link_status"` returns `0`).
  </acceptance_criteria>
  <done>Branch implemented; existing `pnpm --filter web test upload-actions.upsert` (Phase 44 baseline 9/9) still green when re-run after Task 2; no new typecheck regressions in `upload-actions.ts`.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Extend test mock harness and add 5 Vitest cases for the new branch</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts</files>
  <read_first>
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts (full file — lines 1–227 for mock harness, lines 673–773 for buildRow + Tests K/L/M analog)
    - .planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md (upload-actions.po-optional.test.ts section, lines 319–445)
    - .planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md (D-18)
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (the branch implemented in Task 1 — to confirm exact payload shape)
  </read_first>
  <behavior>
    Five test cases (D-18):
    - Test N: insert no_po → asserts insert payload `{ account_id, po_number: null, po_link_status: 'no_po', raw_po_reference: null }`, createdCount === 1.
    - Test O: insert unmatched → asserts insert payload includes `{ po_number: null, po_link_status: 'unmatched', raw_po_reference: 'LOV-999' }`.
    - Test P: update no_po (shipmentId set) → asserts update payload `{ po_number: null, po_link_status: 'no_po', raw_po_reference: null }`, updatedCount === 1.
    - Test Q: update unmatched (shipmentId set) → asserts update payload includes `{ po_link_status: 'unmatched', raw_po_reference: 'LOV-999' }`.
    - Test R: regression — matched/create row does NOT explicitly set po_link_status (D-07 — assert via createShipment mock spy: call args do NOT include `po_link_status` key).
  </behavior>
  <action>
    Step 1: Extend the mock harness in `createMockClient` (existing file lines ~179–223) to capture insert/update payloads and to support the `.select('id').single()` chain that the new INSERT path uses. Per PATTERNS lines 328–358:

    - Change the existing `shipmentsMutations` array type from `Array<{ op: 'update' | 'insert' | 'upsert' }>` to `Array<{ op: 'update' | 'insert' | 'upsert'; payload: unknown }>`.
    - In the mock `update(payload)` builder for the `shipments` table: push `{ op: 'update', payload }` into the tracker.
    - In the mock `insert(payload)` builder for the `shipments` table: push `{ op: 'insert', payload }` and return a chain that supports `.select('id').single()` resolving `{ data: { id: 'new-shipment-id' }, error: null }`.

    If the existing harness already routes other tables through the same mocks, gate the payload-capture by `table === 'shipments'` to avoid noise.

    Step 2: Append 5 new `it(...)` cases to the existing `describe(...)` block. Use the existing `buildRow`, `ACCOUNT_A`, and helper constants. Pattern from PATTERNS lines 362–445:

    ```ts
    it('inserts a no_po row with po_number=null, po_link_status=no_po, raw_po_reference=null', async () => {
      const result = await confirmTemplateImport({
        accountId: ACCOUNT_A,
        accountSlug: 'acme-lsp',
        fileName: 'phase45-no-po.csv',
        rows: [buildRow({ status: 'no_po' })],
      } as never);

      const inserts = shipmentsMutations.filter(m => m.op === 'insert');
      expect(inserts).toHaveLength(1);
      expect(inserts[0]!.payload).toMatchObject({
        account_id: ACCOUNT_A,
        po_number: null,
        po_link_status: 'no_po',
        raw_po_reference: null,
      });
      expect(result.createdCount).toBe(1);
    });

    it('inserts an unmatched row with raw_po_reference verbatim', async () => {
      await confirmTemplateImport({
        accountId: ACCOUNT_A,
        accountSlug: 'acme-lsp',
        fileName: 'phase45-unmatched.csv',
        rows: [buildRow({ status: 'unmatched', poNumber: 'LOV-999', rawPoReference: 'LOV-999' })],
      } as never);

      const inserts = shipmentsMutations.filter(m => m.op === 'insert');
      expect(inserts[0]!.payload).toMatchObject({
        po_number: null,
        po_link_status: 'unmatched',
        raw_po_reference: 'LOV-999',
      });
    });

    it('updates an existing shipment for a no_po row when shipmentId is set', async () => {
      const SHIP_ID = '55555555-5555-5555-5555-555555555555';
      const result = await confirmTemplateImport({
        accountId: ACCOUNT_A,
        accountSlug: 'acme-lsp',
        fileName: 'phase45-no-po-update.csv',
        rows: [buildRow({ status: 'no_po', shipmentId: SHIP_ID })],
      } as never);

      const updates = shipmentsMutations.filter(m => m.op === 'update');
      expect(updates).toHaveLength(1);
      expect(updates[0]!.payload).toMatchObject({
        po_number: null,
        po_link_status: 'no_po',
        raw_po_reference: null,
      });
      expect(result.updatedCount).toBe(1);
    });

    it('updates an existing shipment for an unmatched row threading raw_po_reference', async () => {
      const SHIP_ID = '66666666-6666-6666-6666-666666666666';
      await confirmTemplateImport({
        accountId: ACCOUNT_A,
        accountSlug: 'acme-lsp',
        fileName: 'phase45-unmatched-update.csv',
        rows: [buildRow({
          status: 'unmatched', shipmentId: SHIP_ID,
          poNumber: 'LOV-999', rawPoReference: 'LOV-999',
        })],
      } as never);

      const updates = shipmentsMutations.filter(m => m.op === 'update');
      expect(updates[0]!.payload).toMatchObject({
        po_link_status: 'unmatched',
        raw_po_reference: 'LOV-999',
      });
    });

    it('does not explicitly set po_link_status on matched/create rows (D-07 regression)', async () => {
      // Matched/create rows go through createShipment (already mocked).
      // Spy on the createShipment mock and assert call arg does NOT contain po_link_status.
      // The existing harness mocks createShipment via vi.mock('../shipment-mutations', ...).
      // If the spy returns the original mock fn, inspect its mock.calls[0][0].
      // If a spy needs to be added, do it via vi.mocked(createShipment).
      await confirmTemplateImport({
        accountId: ACCOUNT_A,
        accountSlug: 'acme-lsp',
        fileName: 'phase45-matched-regression.csv',
        rows: [buildRow({ status: 'create', poNumber: 'PO-EXISTS' })],
      } as never);

      const createShipmentCalls = vi.mocked(createShipment).mock.calls;
      expect(createShipmentCalls.length).toBeGreaterThan(0);
      const firstCallArg = createShipmentCalls[0]![0] as Record<string, unknown>;
      expect(firstCallArg).not.toHaveProperty('po_link_status');
    });
    ```

    For Test R, if the existing test file does not already import `createShipment` as a mocked module-level reference, follow the existing pattern (look at how `notifyUploadOutcomeMock` is mocked at lines 64–71) and either reuse an existing spy or add `vi.mocked(createShipment)` after the existing `vi.mock('../shipment-mutations', ...)` block.
  </action>
  <verify>
    <automated>pnpm --filter web test upload-actions.po-optional</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "po_link_status: 'no_po'" apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` returns at least `2` (insert + update assertions).
    - `grep -c "po_link_status: 'unmatched'" apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` returns at least `2`.
    - `grep -c "raw_po_reference: 'LOV-999'" apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` returns at least `2`.
    - `grep -c "not.toHaveProperty('po_link_status')" apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` returns `1` (D-07 regression).
    - `pnpm --filter web test upload-actions.po-optional` reports all tests passing (existing Phase 44 K/L/M plus 5 new N/O/P/Q/R = baseline + 5).
    - `pnpm --filter web test upload-actions.upsert` continues to pass 9/9 (Phase 44 baseline regression).
  </acceptance_criteria>
  <done>All Vitest cases in `upload-actions.po-optional.test.ts` pass; Phase 44 upsert baseline (`upload-actions.upsert.test.ts`) remains 9/9 green.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Authenticated client → `confirmTemplateImport` server action | Server action runs through `enhanceAction` with auth + `shipments.manage` permission (Phase 41/44); `account_id` scoping enforced server-side |
| Server action → `public.shipments` | RLS policies on `shipments` already gate INSERT/UPDATE by `accounts_memberships` membership (existing); new code reuses the same authenticated `client` |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-45-03 | E (Elevation of Privilege) | INSERT/UPDATE bypass account scoping | mitigate | Insert payload pins `account_id: accountId` (D-05); update WHERE clause includes `.eq('account_id', accountId)` (D-06) — both verified by acceptance criteria grep checks above. Reuses existing authenticated `client` (no admin client). |
| T-45-04 | T (Tampering) | Forwarder-supplied `raw_po_reference` injected unsanitized | accept | Field is `text` and stored verbatim per phase decision; React auto-escapes on render (Plan 45-03). No SQL/HTML interpolation in this branch. |
| T-45-05 | I (Information Disclosure) | Logger could leak forwarder data | accept | `logger.error({ ...ctx, status, error }, ...)` follows existing file convention; no PII added to log context beyond what `'create'`/`'update'` branches already log. |
| T-45-06 | D (Denial of Service) | Single bad row aborts entire batch | mitigate | New branch uses `continue` on error (mirrors `'create'`/`'update'`) — one bad row does not block others. |
</threat_model>

<verification>
- `pnpm --filter web test upload-actions.po-optional` → all cases pass (Phase 44 K/L/M baseline + 5 new N/O/P/Q/R).
- `pnpm --filter web test upload-actions.upsert` → 9/9 green (Phase 44 regression baseline).
- `pnpm --filter web typecheck` → no new errors in `upload-actions.ts` beyond pre-existing Phase 43 nullable-`po_number` rollouts in `mbl-queries.ts`/`shipment-mutations.ts`/etc. listed in STATE.md.
- Manual confirmation that the placeholder log line ("Phase 45 will implement the upsert path") is gone (`grep -c "Phase 45 will implement"` → 0).
</verification>

<success_criteria>
- [ ] `confirmTemplateImport` persists `'no_po'` and `'unmatched'` rows via direct insert/update on `shipments`.
- [ ] Insert path sets `account_id`, `po_number=null`, `po_link_status=row.status`, `raw_po_reference=row.rawPoReference ?? null`, plus required defaults.
- [ ] Update path scopes by `.eq('id', row.shipmentId).eq('account_id', accountId)`.
- [ ] Matched/create/update branches remain byte-identical (no explicit `po_link_status` in their payloads — D-07).
- [ ] 5 new Vitest cases (N–R) pass.
- [ ] Phase 44 baseline tests (`upload-actions.upsert.test.ts` 9/9, `upload-actions.po-optional.test.ts` K/L/M) remain green.
</success_criteria>

<output>
After completion, create `.planning/phases/45-confirm-loop-ui-pills/45-02-SUMMARY.md` per the GSD summary template.
</output>
