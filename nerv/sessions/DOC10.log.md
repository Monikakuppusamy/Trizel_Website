# TRZ-DOC10 · lane evidence log

Wave 10, 23 Aug 2026. `AT-SVC-014` (upload + retrieval for the four domestic document types) and
`AT-SVC-013` (access-control inheritance). Worktree `/Users/sr/projects/trizel-ai-doc10`, branch
`lane/doc10`. Database: the Engine's `trizel-pg` (`192.168.1.5:55432`), not the Mac.

## Baseline, before anything changed
`bash domestic/scripts/cleanroom-verify.sh` on `trizel_cleanroom_204004`:
```
CLEAN-ROOM VERDICT: PASS
applied=564 (platform 495 + domestic 69/69) env-only-fail=3 unexpected-fail=0
pgTAP 1184 across 28 suites · vitest 757 · 0 failing
```
(computed from the log, not typed: `grep -oE "ok=[0-9]+/" | paste -sd+ | bc` and the same for vitest.)

## The defect AT-SVC-013 turned out to be about · measured, not inferred
On that seeded database, signed in the way the demo API signs a user in (`request.jwt.claims` +
`set role authenticated`), as `ravi` — the seeded driver, platform role `lsp_driver`, permissions
`shipments.view` and `shipments.pickup`:

| table | before dom102 | after dom102 |
|---|---|---|
| `customer_invoices` | 0 | 0 |
| `customer_invoice_lines` | 0 | 0 |
| `lr_charge_lines` | 0 | 0 |
| `house_records` | 61 | 61 |
| `lr_documents` (all) | **90** | **89** |
| `lr_documents` where `kind='tax_invoice'` | **1** | **0** |
| the bytes of that document | **19,190 bytes, invoice `BLIS/INV/26-27/00001`** | no rows |

`suresh` (lsp_delivery_staff) read the same. `raghav` (lsp_accounts, a money seat) reads 90 / 1
before AND after — the gate closed the leak and cost the legitimate seat nothing.

Migration 064 gated the money TABLES against a handset in wave 5. It did not gate the rendered COPY
of the same money, because `lr_documents` is not a money table by name.

## Files
- `apps/web/supabase/migrations/20260823191001_dom102_document_access_inheritance.sql`
- `apps/web/supabase/migrations/20260823191002_dom103_document_upload_path.sql`
- `domestic/migrations/tests/doc_access_inheritance.test.sql` — **51 assertions, 51 ok**
- `domestic/packages/domain/src/documentService.ts` — `upload()`, the four kinds, the ceiling
- `domestic/packages/demo-api/routes/doc.ts` — `POST /doc/upload`

## Rule 12 · every check proved able to fail
Each break was injected inside the suite's own rolled-back transaction, so nothing persisted
(verified after: 6 restrictive policies and 3 ceiling constraints still present).

```
BREAK: drop lr_documents_parent_lr_visibility        -> 6 not ok  (SH-02, PO-02, IN-01, IN-02, IN-03, MN-11)
BREAK: drop lr_documents_money_visibility            -> 5 not ok  (SH-02, SH-06, MN-03, MN-04, MN-05)
BREAK: drop lr_documents_byte_ceiling                -> 3 not ok  (SH-07, CE-01, CU-06)
BREAK: drop lr_documents_parent_lr_write_visibility  -> 3 not ok  (SH-02, WR-01, CU-06)
BREAK: drop photo_upload_staging_declared_ceiling    -> 2 not ok  (SH-08, CE-06)
BREAK: never seed the planted document               -> 4 not ok  (FX-01, FX-02, IN-05, CU-06)
```
The last one is the control the brief asked for: with the fixture removed, IN-01..IN-03 still read
zero — and FX-01/FX-02/IN-05 catch that they are reading zero from an empty table rather than from a
policy. "Reads 0" is only evidence when something exists to be refused.

And the policies themselves, broken directly on the seeded database (rolled back):
```
parent-LR policy dropped -> priya reads another carrier's document by id: 1 row, bytes '%PDF-1.4x'
                            and her total visible documents goes 90 -> 91
money policy dropped     -> ravi reads BLIS/INV/26-27/00001
```

## A defect found in the test, by the test (rule 12 on the person applying rule 12)
WR-01 first read `insert ... select ... from house_records where lr_number='…980002'`. For a seat
that cannot see that LR the SELECT returns no rows, so the INSERT inserted nothing, threw nothing,
and pgTAP reported `caught: no exception`. A write-refusal assertion has to NAME the id, or it
proves only that the seat could not find the row to try. The ids are now captured as `postgres`
into `ih_lrs` and named directly; `WR-00` asserts the id is in hand before the two writes run.

## The question, answered directly: can a document be fetched by GUESSING its id?

**No — and it could before migration 102.** Two independent ways in, both closed, both proved by
planting a real row and naming its exact id rather than by checking that a list endpoint filters.

### 1 · a document whose PARENT belongs to another carrier
The row is built so the tenant policy from dom010 is satisfied *completely*: `account_id` is the
caller's own carrier, `house_record_id` points at the rival carrier's LR. Nothing before dom102
asked whether the parent was theirs.

| probe | before dom102 | after dom102 |
|---|---|---|
| `select … where d.id = <exact id>` as the ops desk (RLS) | **1 row, bytes `%PDF-1.4x`** | **0 rows, 0 bytes** |
| that seat's total visible documents | 91 | 90 |
| the same row read as `postgres` (RLS bypassed) | 1 | **1** — the refusal is a decision, not an empty table |
| `GET /doc/documents/<exact id>/file` as `priya` and as `meena` | 200 | **404** |

### 2 · the printed tax invoice, to a seat that cannot see the invoice
`ravi` is the seeded driver: `shipments.view`, `shipments.pickup`, nothing else. He *can* see the
LR — inheritance does not make the rule narrower than the parent, and he is carrying the load — so
the lorry receipt and the POD stay his to read. The invoice does not.

| probe | before dom102 | after dom102 |
|---|---|---|
| `GET /doc/documents/<tax invoice id>/file` as `ravi` | 200, 19,190 bytes | **404** |
| the same, as `priya` (holds `costs.view`) | 200 | **200** |
| asked of Postgres directly as `ravi` / as `priya` | 1 / 1 | **0 / 1** |

The last row is the AT-PLT-015 property restated for documents: no path where the API allows what
RLS denies, or the reverse. The API returns 404 *because* RLS returns no row — proven by dropping
the two restrictive policies and re-running the same HTTP suite, which then answered **200** to
both the planted-parent fetch and the driver's invoice fetch (3 failed | 15 passed).

## DR-05 · not weakened, and passing for the same reason as before
`doc_generated_documents.test.sql` DR-05 asserts a customer session reads `public.lr_documents` as
zero rows. It still does, and the mechanism is unchanged: dom010's PERMISSIVE tenant policy already
excludes a customer, who holds no role on the carrier's account (ADR-013). Everything dom102 adds is
RESTRICTIVE — it can only subtract from what the permissive policies already allow — and is scoped
`to authenticated`, which leaves the SECURITY DEFINER readers (`portal_document_bytes`,
`portal_document_bind_bytes`) untouched. The assertion was not edited.

Restated in this lane's own suite against a table that holds real rows, so it cannot be true because
the table is empty:
```
CU-01  the customer refreshes its own slice, as a portal page load does          ok
CU-02  and still cannot read public.lr_documents at all                          ok   (4 rows exist)
CU-03  while its own lorry receipt IS offered through the portal projection      ok
CU-04  and the SECURITY DEFINER door hands over the real bytes                   ok
CU-05  the POD too, the path the delivery module has always used                 ok
```
CU-03/CU-04 are the guard against DR-05 passing for the wrong reason: if the portal had broken, the
customer would read zero everywhere and DR-05 would still be green.

## AT-SVC-014 at the wire · 18 tests
`packages/domain/tests/docUpload.integration.test.ts`, black-box over the demo API on 8808:
all four kinds (lr, mawb, tax_invoice, pod_photo) upload and hand back byte-identical files; a
second upload of a kind stands in front of the first and **both stay retrievable**; 413 over 20 MiB
(and 413 from the content-length header alone, proved through a raw socket because node's fetch
rewrites that header); 415 off the allow-list; `IMAGE/JPEG` accepted; 422 for `credit_note`,
`signature`, `other`, `invoice`, for an empty file and for a payload that is not base64; 403 for
`ravi` AND for `suresh` (who holds `documents.view` but not `documents.generate`); 404 for another
carrier's LR and for a uuid that is not an LR, with the same error name so neither is a probe.

Re-runnable: two consecutive runs left the tenant at exactly 90 documents, the baseline count.

Rule 12 on this suite — each break restored afterwards:
```
BREAK: assertCanUpload removed          -> 1 failed (the 403 test)
BREAK: the size check removed           -> 1 failed (the 413 test)
BREAK: the content-type allow-list gone -> 1 failed (the 415 test)
BREAK: dom102's two SELECT policies dropped on the database
                                        -> 3 failed: planted-parent fetch 200 (want 404),
                                           driver's invoice fetch 200 (want 404)
```

## tsc
`npx tsc --noEmit -p tsconfig.json` in `domestic/`: **32 errors**, the known pre-existing baseline,
in `routes/cus.ts`, `settingsConfig.ts`, `cusCustomers.integration.test.ts`,
`fltFleet.integration.test.ts` — all TRZ-GATE10's. **Zero** in anything this lane wrote, including
the 343-line new test file.

## Shared files · what a four-way merge sees
| file | change | shape |
|---|---|---|
| `scripts/cleanroom-verify.sh` | **step 8n**, 15 lines | pure insertion, immediately before `kill "$DEMO_PID"` |
| `scripts/seed-demo.sql` | DOCUMENT MUTATION OWNERSHIP, 16 lines | pure insertion, a comment block above FLEET MUTATION OWNERSHIP |
| `migrations/reverse/REVERSE.sql` | 1 line | regenerated, header count 68 -> 71 |

No customer code, no phone number, no invoice number, no LR number is claimed. The only namespace
this lane takes is `public.lr_documents` rows against `BLIS/MAA/26/000983`, which is TRZ-DOC's own
block, and the claim is in the same commit that uses it.

## Two defects found by reading, after the suites were already green

Both were found by re-reading my own code against the schema and the grant lists rather than by a
test, and in both cases the reason no test caught them is worth more than the fix.

**1 · the upload path wrote filenames into `device_id` (dom104).**
`documentService.upload()` bound `filename` to the eleventh insert parameter, which is `device_id`.
The suite asserted `filename` on the RESPONSE, where it is echoed straight from the request, so all
eighteen tests passed while every desk upload polluted the column that answers "which handset
captured this" — a column `server.ts` fills from the `x-device-id` header and
`demoApi.integration.test.ts` asserts. dom104 gives the filename `source_filename`, leaves
`device_id` null for a desk upload, and comments both columns. The suites now read the COLUMNS back:
`source_filename` set, `device_id` null, `uploaded_by` present, and `byte_size = octet_length(bytes)`.
*An assertion on an echo is an assertion about the request, not about the system.*

**2 · an RLS refusal on upload arrived as a 500.**
`documents.generate` is held by six roles; five also hold one of migration 064's seven money
permissions, so they clear both the route's gate and the policy on a tax-invoice upload. The sixth
is `owner`, which dom061 deliberately withholds `costs.view` from (a customer holds `owner` on their
own account; AT-COM-017 requires `costs.view` to reach no customer-facing role). A genuine account
owner uploading a scanned tax invoice therefore passes the route and is refused by the policy.
`routes/doc.ts` now maps SQLSTATE 42501 to 403 with a sentence. Mapped by SQLSTATE rather than by
re-listing the seven permissions in TypeScript, because a third copy of that list is what migration
102 refused to write. **Not reachable from any demo login** — `owner` has no `field_personas` row and
cannot sign in — so it is recorded as a checked FACT instead: `GP-01` asserts that the set of
`documents.generate` holders with no money permission is exactly `{owner}`, and a later migration
that widens `owner` fails the assertion.

## The environment, and what it stopped
The Mac fell off the LAN onto an iPhone hotspot (`172.20.10.6`; `route get 192.168.1.5` shows the
gateway as `172.20.10.1`, i.e. the LAN is gone, not slow) and `tailscale status` reports
`scarlet-engine … offline`. So `trizel-pg` is unreachable by either route. Everything below was
measured BEFORE that; everything committed after it is typechecked (`tsc` 32, the known baseline)
and re-verified against the database as soon as it returns.

## A defect in the verification scripts, found while trying to run the rehearsal
`apply-reverse-rehearsal.sh` and `schema-snapshot.sh` both `cd` into `domestic/` and then
`source "$(dirname "$0")/lib/schema-dump.sh"` — a path relative to the CALLER's working directory.
Run as `bash domestic/scripts/apply-reverse-rehearsal.sh` from the repository root they looked for
`domestic/domestic/scripts/lib/schema-dump.sh`.

It failed LOUDLY, not silently: all four `dump_schema` calls are guarded with `|| exit 1` and
`schema-snapshot.sh` checks the status, so this was never a false pass. What it was is a failure
whose message names a helper whose path exists. Same class as the `/tmp`-only shim
`cleanroom-verify.sh` fixed on 23 Aug. `SCRIPT_DIR` is now captured before the `cd` and the `source`
is guarded; both scripts reach their first database call from either working directory.

## NOT RUN · stated plainly

Two verifications this lane owes were **not run**, because the Engine's `trizel-pg` went offline
mid-session and the coordinator confirmed independently that it is down (`tailscale status`:
`100.89.22.3 scarlet-engine … offline, tx 4056 rx 0`; ping 100% loss; SSH timeout). The Mac also
moved onto an iPhone hotspot, so the LAN path is gone separately. No fallback to the Mac's local
Postgres was attempted, and none should be: this lane's subject is storage and access control, and
the Mac's permissive grants are the exact thing that would hide a mistake in it.

| owed | state |
|---|---|
| `bash domestic/scripts/cleanroom-verify.sh` **with these changes** | **NOT RUN** |
| `bash domestic/scripts/apply-reverse-rehearsal.sh` | **NOT RUN** (it has never once been run against dom102-104) |

What WAS run on the Engine, before it went down:
- the **baseline** clean-room, on `trizel_cleanroom_204004`: **PASS**, `applied=564 (platform 495 +
  domestic 69/69)`, **1184 pgTAP / 28 suites / 757 vitest**, 0 failing. That is the bar, measured
  from the log rather than typed.
- `doc_access_inheritance.test.sql` at **51 assertions, 51 ok, 0 not ok**, plan matching, against
  that database with dom102 and dom103 applied.
- `docUpload.integration.test.ts` at **18/18**, twice, leaving the tenant at exactly 90 documents
  both times.
- every rule-12 break listed above.

What was written AFTER the Engine went down and is therefore **typechecked but not executed**:
`dom104` and `source_filename`; the two new assertions `GP-01` and `SH-09` (plan 52 -> 53); the
SQLSTATE 42501 -> 403 mapping; the explicit `with check` on the money UPDATE policy; and the vitest
column read-backs. All of it must go through the clean-room before this lane is called done.

Statically verified without a database, since that is what was available:
- `plan(53)` equals **53** assertion calls and **53** unique labels (the harness compares
  `ran N of planned N`, and this is the check I got wrong the first time: plan(46) against 50).
- the six policies are all `as restrictive … to authenticated`, three SELECT/INSERT/UPDATE for the
  parent-LR rule and three for the money rule; **no `for delete` and no DELETE grant** appears
  anywhere in dom102/103/104; the only `drop policy` statements name this lane's own policies.
- `doc_generated_documents.test.sql` is **untouched by this lane** (`git diff --stat` empty) and
  DR-05 reads verbatim: `select is((select count(*)::int from public.lr_documents), 0, 'DR-05: and
  the customer still cannot read public.lr_documents at all');`
- the PLT write-path census matches in both directions: the scanner extracts `/doc/*`,
  `/doc/backfill`, `/doc/upload`, `re:/doc/lr/(`, `re:/doc/mawb/(`, `re:/doc/invoices/(`,
  `re:/doc/documents/(` from `routes/doc.ts`, and every one is registered; `/doc/upload` is the only
  addition and it carries a non-empty `required_permissions`.
- `REVERSE.sql` is **byte-identical to a fresh `generate-reverse.py` run**, so it is generated and
  not hand-edited.
- `npx tsc --noEmit -p tsconfig.json` in `domestic/`: **32 errors**, the known baseline, all in
  TRZ-GATE10's four files. Zero in anything this lane wrote.

## One thing found on the way, not part of the task
`REVERSE.sql` arrived **already stale**: its header said "the down path for the 68 domestic
migrations" while `ea2522f` carried **69**. `generate-reverse.py` had not been re-run after the last
migration before this lane's. Regenerating for dom102-104 also picks that up (68 -> 72). Rule 14's
family: a count in a file a human reads goes stale the next time somebody adds a migration, and this
one is generated precisely so it should not have.
