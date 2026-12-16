---
status: diagnosed
trigger: "Could not load POs error toast appears when typing a non-matching PO in the combobox on the Unmatched POs page. mappingMode=true suppresses the free-text UI affordance but the error handler still fires and shows the toast."
created: 2026-05-03
updated: 2026-05-03
---

## Current Focus

hypothesis: The toast fires because `searchPurchaseOrdersAction` is **throwing**, not returning an empty array. The `.catch` branch in `po-autocomplete-combobox.tsx:68-73` calls `toast.error(...)` unconditionally, regardless of `mappingMode`. The combobox lacks a mappingMode-aware error path: in mappingMode, an error should also be silenced (treated like empty) since the UX truth is "silent empty state only".

test: Read query/action/wrapper code paths and trace what happens on a non-matching query.
expecting: Confirm the empty-results path returns `[]` (no throw), so the toast can only mean a thrown error — pointing to a sibling-bug linkage.
next_action: Report ROOT CAUSE FOUND.

## Symptoms

expected: Typing a non-matching query (mappingMode=true) shows only "No active POs found" empty state. No toast.
actual: A "Could not load POs" error toast appears alongside the empty state.
errors: Toast text "Could not load POs. Your typed value will be saved."
reproduction: Sign in as shipper; open `/home/<account>/shipments/unmatched-pos`; click PO combobox; type `ZZZZZZ`.
started: After Phase 46 mappingMode wiring (plan 46-05), but the toast logic itself is from Phase 26.

## Evidence

- checked: `po-autocomplete-combobox.tsx:64-76` — `searchPurchaseOrdersAction({...}).then(setResults).catch(toast.error)`. Toast fires only when the promise rejects (action throws).
- checked: `po-actions.ts:29-37` — wraps `searchActivePurchaseOrders` via `enhanceAction({auth:true, schema})`. If schema parse fails or query throws, the wrapper throws.
- checked: `po-queries.ts:130-177` — `searchActivePurchaseOrders` returns `[]` (line 147) on zero matches. It does NOT throw on empty results. It DOES throw if Supabase `error` is non-null (line 145) — i.e. on RLS/permission/connectivity error.
- checked: `po-schemas.ts:39-42` — schema requires `accountId` UUID + `query` 2..100 chars. The combobox already gates on `length >= 2`, so schema is satisfied for "ZZZZZZ".
- checked: `unmatched-pos-table.tsx:183-197` — passes `mappingMode` correctly.
- implication: Empty results alone do NOT cause a toast. A toast means the underlying query/action **threw**. The most likely source is the same root cause that the sibling agent is tracking on the `searchPurchaseOrdersAction-no-results` blocker (RLS/role/account-scope issue causing the Supabase query to error rather than return empty for shipper).
- secondary issue: Even once the underlying throw is fixed, the combobox `.catch` is not mappingMode-aware. A future transient failure would still show a toast in mapping mode, conflicting with the "silent empty state" UX contract for that mode.

## Eliminated

- hypothesis: Empty-array success is being mishandled as error (case c in prompt).
  evidence: `.then((data) => setResults(data ?? []))` accepts `[]` cleanly. No code path treats empty array as a throw.
  timestamp: 2026-05-03

- hypothesis: Action returns an `{error}` envelope that the combobox treats as toast trigger (case b).
  evidence: `enhanceAction` returns the inner function's return value verbatim. `searchActivePurchaseOrders` returns `PoSearchResult[]`, never an envelope. No envelope handling in combobox.
  timestamp: 2026-05-03

## Resolution

root_cause: `searchPurchaseOrdersAction` is **throwing** on the shipper user's request (likely the same RLS/account-scope blocker the sibling agent is investigating). The combobox's `.catch` at `po-autocomplete-combobox.tsx:68-73` shows a toast unconditionally; in mappingMode the UX contract requires a silent empty state, so even after the throw is fixed the catch handler should be mappingMode-aware.

fix: (deferred — diagnose only)
verification: (deferred — diagnose only)
files_changed: []
