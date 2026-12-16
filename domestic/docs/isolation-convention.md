# Isolation Convention · the standard every new migration must cite

**Task:** AT-PLT-004 (PLT-02) · **Status:** BUILD-READY · **Author:** NERV atomic task, 22 Aug 2026
**Source of truth:** `05-domain-and-data-architecture.md` §6.0, verified against the real export
(`trizel-ai-develop`, 574 migration files under `apps/web/supabase/migrations/`).

> One page. If a migration does not match every rule below, it does not merge.

---

## 1. The isolation column

Every tenant-scoped table carries this column, verbatim:

```sql
account_id uuid references public.accounts(id) on delete cascade not null
```

Rules:

- **Never** `tenant_id`. It appears zero times across the 158 live tables. A table using it
  inherits no policy, joins nothing, and is invisible to every existing RLS-aware query.
- Every tenant-scoped record carries this **explicit** column. Never rely on relationship
  traversal (e.g. joining through a parent row) to establish ownership · RLS cannot see through
  a join to decide row visibility.
- The server derives tenant context from the authenticated session. **The client never asserts
  its own `account_id`.**
- Global reference data (currencies, countries, UOM, `weight_breaks`) legitimately carries no
  `account_id` · see §5 for how to tell the difference.

## 2. The RLS policy template · one policy per verb

Enable RLS, then create four policies named `<table>_<verb>_policy`:

```sql
alter table public.<table> enable row level security;

CREATE POLICY "<table>_select_policy" ON public.<table>
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

CREATE POLICY "<table>_insert_policy" ON public.<table>
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

CREATE POLICY "<table>_update_policy" ON public.<table>
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

CREATE POLICY "<table>_delete_policy" ON public.<table>
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );
```

`account_id = (SELECT auth.uid())` covers personal accounts (the account IS the user).
`has_role_on_account(account_id)` covers team accounts (the user holds a role on that account).
INSERT uses `WITH CHECK` instead of `USING` · everything else is identical across all four verbs.

**Append-only tables are the one exception.** `domain_events` (doc `05` §6.2, Migration 3) gets
`SELECT` and `INSERT` policies only. No `UPDATE`, no `DELETE` policy at all · not "always false",
simply absent, so the operation is refused by RLS default-deny.

### 2.1 Acceptance evidence · character-for-character match, independently re-verified

The template above is not invented; it is copied from a real, currently-applying policy in the
export. Re-verify with:

```bash
grep -n "account_id = (SELECT auth.uid())" \
  apps/web/supabase/migrations/20250617120012_add_account_id_to_rate_card_tables.sql
```

**File:** `apps/web/supabase/migrations/20250617120012_add_account_id_to_rate_card_tables.sql`
**Table:** `rate_card_lane_pairs`

| Verb | `CREATE POLICY` line | `USING`/`WITH CHECK` body |
|---|---|---|
| SELECT | 44 | 45–48 |
| INSERT | 51 | 52–55 |
| UPDATE | 58 | 59–62 |
| DELETE | 65 | 66–69 |

Quoted verbatim (SELECT, lines 44–48):

```sql
CREATE POLICY "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );
```

This is byte-identical to the template in §2 with `<table>` substituted for `rate_card_lane_pairs`.
28 occurrences of the exact string `account_id = (SELECT auth.uid())` exist across the migration
set (confirmed by grep, 22 Aug 2026), so this shape is the repository's own convention, not a
one-off.

**Honesty note for the next reviewer:** `rate_card_lane_pairs` itself later grew a *more*
complex policy (`20250803140000_fix_rate_card_lane_pair_visibility_comprehensive.sql`) that adds
vendor/marketplace visibility clauses on top of this base pair. That is a business-specific
extension layered on the same skeleton, not a contradiction of it · the two-clause form above
remains the correct starting template for a new table with no such cross-tenant marketplace
requirement, which is every table this programme adds (see `rate-card-delta-spec.md` for the one
place marketplace-style visibility already exists and why domestic air should not inherit it).

### 2.2 Who may WRITE what · the restrictive write gates (TRZ-179, dom121 to dom124; TRZ-180, dom125 and dom126; TRZ-195, dom127; TRZ-203, dom130)

The four-policy template above is TENANT isolation and nothing else: it asks whether the caller belongs to
the account, never what the caller may do there. dom064 and dom113 added restrictive SELECT policies to say
which seats may SEE a money table. TRZ-179 and TRZ-180 do the same for writing. The rule for any domestic table that
`authenticated` can write:

1. **One restrictive policy per command**, named `<table>_write_gate_insert`, `_update` and `_delete`,
   `as restrictive ... to authenticated`, never `for all` (a restrictive `for all` would also restrict
   SELECT). They AND onto the four permissive policies and take access away; nothing is rewritten. A gate may be
   conditioned on the KIND of row, in the idiom dom102 uses for the money kinds: `lr_documents` carries one INSERT gate,
   `kind <> 'pod_photo' or trz_may_see(account_id, array['shipments.deliver','documents.generate'])` (dom130), which gates
   a POD photo and admits every other kind exactly as before. The census names the kind a gate applies to.
2. **Keyed on the permissions the services already assert**, as a `text[]` literal inside the policy and
   through `public.trz_may_see(account_id, array[...])`: `invoices.create|admin` for the invoice chain,
   `shipments.manage` and the four leg permissions for the LR, `rate_cards.create|edit|manage` for a card,
   `notifications.dispatch` for the outbox, `reports.rebuild` or `invoices.process` (the finance personas) for the
   reporting projection, `shipments.deliver` for POD photo staging, and `shipments.deliver` or `documents.generate` for filing
   a `pod_photo` document (the handset route asserts the first, the desk upload the second, so the gate is their union:
   7 of the 25 roles; it gates the INSERT only, see rule 6). The set is the union of what every code path that does that
   command on that table asserts, so the database is the floor under the services and never above them.
   A command no code performs takes the narrowest owning permission (a driver appends customer references
   and may not edit or delete them). **A money line is never written on `shipments.view`**: adding or
   removing a charge or cost line, including by applying an approved rate card, needs `shipments.manage`,
   `invoices.create` or `invoices.admin` (CR-36, dom127). A view permission sees; it does not price. Where a
   route names a persona list that admits roles the registry's permission (`public.trz_write_paths`) does not,
   the gate is the union and never refuses what the route offers: dom125 admits `invoices.process` beside
   `reports.rebuild` because the report routes admit the finance personas. Where a route asserts nothing at all
   (`/photos/chunk`), the gate may follow the registry's `required_permissions` (`shipments.deliver`, dom126) when
   the flow downstream already requires that permission: the route's only product is a POD photo that CapturePOD
   consumes, and CapturePOD requires `shipments.deliver`. The migration header states which seats the difference affects.
3. **`security invoker` functions write as the caller.** The tracker trigger runs as the seat that issues an
   invoice, so the issuing permission belongs on the tracker insert too. `draw_down_spend_authorisation` and
   `reverse_spend_drawdown` did the same until `dom144` (TRZ-197), which made them `security definer` with their own
   check (`invoices.create` or `invoices.admin`), narrowed the authorisation UPDATE gate to `purchase_orders.manage`
   and withdrew INSERT on `spend_drawdown_ledger`: a permission admitted to write a table for a function's sake also
   writes it directly, and here that was a PO's ceiling. Where a function writes what its caller must not, make it a
   definer with its own check rather than widen the gate. Write that check so a null fails closed:
   `trz_may_see` is null when `auth.uid()` is, and `if not null` skips the refusal, so wrap it in
   `coalesce(..., false)` and admit the service role and owner sessions by name if they must call it. The same holds
   for the reporting projectors (`rpt_refresh_reporting_projection`, `rpt_consume_events`) and for the number
   allocators (`next_invoice_seq`, `next_credit_note_seq`, `next_lr_number`, and `next_job_number`, dom139, which the
   `master_shipments` insert trigger calls as the seat creating the master): an allocator is ONE upsert, so the
   first number of a series is an INSERT and every later one an UPDATE by the same seat, and the INSERT and UPDATE
   gates must admit the same seats. The outbox processor's claim is a row lock (`for update skip locked`), which
   skips a row the UPDATE gate hides: a seat that holds `notifications.dispatch` on one tenant and not on another
   claims, marks and dead-letters only the first tenant's rows, even for a claim that names no tenant. The processor's
   own claim named none when this gate was written and names its tenant since TRZ-200
   (`runOutboxOnce(tx, { accountId })`), so for a run that names one the gate is a second line and not the only one.
   `security definer` paths (`submit_portal_booking`, `assign_mawb`) are not touched by a policy.
4. **Append-only tables are the exception, and stay as section 2 says**: `invoice_receipts` gets an INSERT gate and
   no UPDATE or DELETE policy and no such privilege. `spend_drawdown_ledger` has no write policy and no write
   privilege at all since `dom144`: only the two drawdown functions write it.
5. **A census keeps it true.** `packages/domain/tests/writeGates.integration.test.ts` derives the domestic
   tables that `authenticated` can write, requires each to be gated for every command it can perform or to
   be listed there with a reason, compares each policy to a typed specification exactly (a kind-conditioned
   gate names the kind it gates, and the matrix files a row of another kind as every role to show it is
   admitted), checks that every permission set a service exports is admitted by the live policy, and runs
   every platform role against every gated table. A new table with DML grants and no gate fails it by name.
6. **A set that is a decision is listed, not guessed.** When the right set is not something the code determines
   (`devices`, `processed_operations`, `domain_events` INSERT with `outbox` INSERT), the table stays in `UNGATED` with
   the reason, the specification marks the command `OPEN` where the table's other commands are gated, and the options
   and the evidence are in the header of the migration that recorded the decision (dom126). Taking the decision
   then means deleting or narrowing the `UNGATED` entry and doing what the chosen option names: adding the policies,
   or changing a privilege, or moving the write into a function. One decision of this kind is recorded without an
   `UNGATED` entry: the UPDATE of `lr_documents` is `OPEN` in the specification and pinned by the matrix and by
   `doc_pod_photo_write_gate.test.sql`. A seat that can see a document can overwrite a stored `pod_photo` and can change
   a document's kind to `pod_photo` with an UPDATE of its own (a generated document the application stored excepted since
   `dom173`: its id would stop matching its kind), so the INSERT gate bounds who can file a POD photo directly and not every way such
   a row can come to exist. Whether to gate that UPDATE is still not decided.
   The service's own route to the same outcome is closed (part of TRZ-203, 18 Oct 2026). `documentService.store()`
   upserted on `(account_id, operation_id)` without setting the kind, and the operation id of a generated document is a
   function of its kind and house record (`documentOperationId`), so a seat that filed a row of its own at the id of a tax
   invoice (derived from the lorry receipt alone) made the next store of that invoice leave the invoice bytes in the
   seat's row, under the seat's kind, where a driver could read them. The review of `dom130` measured it for `pod_photo`,
   `other` and `lr`, and `documentService.integration.test.ts` shows it for `mawb` and `signature` too. `dom130` refused
   only the `pod_photo` form, and no UPDATE policy closes the rest: in an `ON CONFLICT DO UPDATE` a policy sees only the
   stored row, whose kind does not change (a restrictive `using (kind <> 'pod_photo')` turns the `pod_photo` form into a
   store that fails with `42501` and leaves the other kinds open, measured by that review). `store()` now updates a row at
   the id only where that row has the kind and the house record of the document being stored, and otherwise writes
   nothing and raises `DocumentCollisionError`, which the document routes answer with HTTP 409 and `/doc/backfill` lists
   by name. The same test file is red on `8f86b8f` and green here. The slot of a generated document could also be held
   without damaging anything, and that is closed too (`dom173`, part of TRZ-203, 18 Oct 2026). The application's own
   photo route inserted a `pod_photo` at whatever operation id the client sent, and a direct INSERT could file a row of
   any kind the seat's role may file there, so a seat could hold the slot of a lorry receipt, an air waybill copy, a tax
   invoice or a credit note, and `store()` refused that document on every attempt until the row was given another
   operation id (shown on 18 Oct 2026 for a lorry receipt's id: the chunk was answered 200, then `POST /doc/lr/:id` was
   answered 409 on every attempt, and the row stayed). Now `lr_documents_generated_id_reserved`, a CHECK, makes a
   version-5 operation id the generated document's own: a row may hold one only if it is a generated row and the id is
   exactly the one its kind, house record and (for a credit note) number compute. It binds every writer, on INSERT and
   on UPDATE, and changes no grant and no policy, so the census and the open UPDATE decision are as they were. A stored
   generated document can no longer be re-kinded or moved to another house record, and a stored credit note can no longer
   be renumbered (the other documents' numbers are not part of their ids and stay editable); a row of any other kind can
   no longer be filed at, or moved onto, such an id. `POST /photos/chunk` asks first (`isGeneratedDocumentId`, the same
   rule in code) and answers 400 `reserved_operation_id` before it stages anything; the handset and every test make
   version-4 ids, so none is refused. `doc_generated_id_reserved.test.sql` and cases of the `documentService`, `docRoutes`
   and `generatedDocumentId` suites are red on `b7be01f` and green here. Two things remain. (1) A database that already
   holds a row which breaks the rule cannot take `dom173`: the file adds the constraint in one block that tests every stored
   row, and when one breaks it the block fails, the file stops with 23514 and a message that names the remedy, and nothing
   is left behind in any way of running the file that was measured (`psql -f` with or without `ON_ERROR_STOP`, `psql -1`).
   It stops and does not leave the constraint NOT VALID with a warning because every UPDATE of such a row is
   refused until it is re-keyed, and issuing a full credit note updates the tax invoice rows of its invoice
   (`withdraw_invoice_documents`), so a warning would have become a failure in a customer-facing flow later. ADR-014, Decision 3, gives the remedy (another operation
   id, which keeps the row as evidence) and the read-only query that lists every row the constraint rejects, including
   one that merely holds a slot and one whose document is never stored again. Until a database has taken the migration,
   `store()` still refuses that document by name (the 409 above, which is now the only way it arises), and a row the old
   `store()` wrote an invoice into keeps the invoice bytes readable by a driver until someone gives it another operation
   id or removes it: nothing repairs it. (2) Who may write `lr_documents` is as it was. The UPDATE stays open: a seat
   that can see a document can still overwrite its bytes. And a seat can still INSERT a row that claims to be generated,
   of the right kind and house record, at the document's own id (`origin` is a column the writer sets); its bytes sit
   there until the document is stored, and `store()` then replaces them, so nothing is blocked.
   The census counts any restrictive policy as a gate
   and the table carries the restrictive visibility policies of dom102, so an `UNGATED` entry for it would fail as
   already gated. The same table lets a seat file a document into its own personal account against a lorry receipt it
   can see (`trz_may_see` admits the caller's own account and nothing ties a document's account to its receipt's);
   that is not specific to `pod_photo`, is pinned by `PA-01`, and is not decided here.
7. **A refused UPDATE or DELETE raises nothing, so the code that issues one counts the rows.** An INSERT a gate
   refuses raises `42501`; an UPDATE or DELETE the gate hides matches no row and returns success, and a handler
   that carries on after it reports work as done that was not. `POST /photos/chunk` requires each write to its staging
   row to change exactly the one row it names, and rolls the transaction back otherwise (TRZ-180), and
   `packages/domain/src/lrStatusWriter.ts` counts the row its status write returns. So do the demo API's command
   handlers (TRZ-201, finding 1 of the post-hoc review of PR 182): they admit a seat by its PERSONA, which the database
   never looks at, so a seat whose platform role has drifted from its persona passes the route and is hidden from the
   row. Every UPDATE in `packages/demo-api/server.ts` and `routes/ops.ts` passes its result to `requireOneRow`
   (`packages/demo-api/changedRows.ts`), which throws unless the statement changed the one row it names; the command is
   refused with HTTP 500, the transaction rolls back and nothing reaches `processed_operations` or `domain_events`, so
   the same `operation_id` works once the seat is repaired. `commandWriteCountCensus.test.ts` fails on a bare UPDATE or
   DELETE in those files, and `commandWriteRefusal.integration.test.ts` shows ten of the twelve refused with a drifted
   seat (the other two, which the real gate cannot separate from the statement beside them, with a temporary policy). A
   new handler that admits by persona (or by anything the policy does not read) does the same. The domain services that
   UPDATE or DELETE a gated table (`invoiceService`, `creditNoteService`, `provisionService`, `spendAuthService`,
   `rateCardService`) assert the permission set the gate checks before every such statement, and
   `writeGates.integration.test.ts` compares the sets, so a seat they admit is admitted. **The last case, measured 18 Oct 2026, was the outbox send pass (TRZ-202):** `POST /svc/outbox/run` admits a seat by
   persona (operations, supervisor), and the outbox processor behind it asserts no permission. Its send pass used to send a
   queued notification and only then mark the row sent, and it read the result of neither that UPDATE nor the
   mark-as-failed UPDATE beside it. For a seat the `notification_dispatches` gate hides (one without
   `notifications.dispatch`) the mark changed no row, the dispatch stayed queued, and every pass sent it again: HTTP 200
   with `sent` at 20 per run for one notification, measured with the in-app adapter, and a failing adapter was called 20
   times in a run because its failed mark was hidden too. Now the pass asks the database, before it calls an adapter,
   which of its candidates the session can lock for update (a locking read applies the UPDATE policy and a plain SELECT
   does not), sends only those and counts the rest in `unclaimed`; and both outcome UPDATEs `returning id` and are read.
   A mark that changes no row is re-read: a dispatch another run already recorded is left alone, and a dispatch still
   queued or failed stops the run with `DispatchMarkRefusedError` (HTTP 500), because the adapter has been called and the
   send cannot be recorded. The route asks for `notifications.dispatch` itself and answers 403 before anything is claimed (the
   founder's decision on TRZ-202, its own commit), so a seat that has drifted from its persona is told which permission it
   lacks and the processor's refusal is the floor under that check. `outboxSendPass.test.ts` (pure), `outboxSendGate.integration.test.ts` (the real policies, an
   adapter spy) and `demo-api/outboxRunRefusal.integration.test.ts` (HTTP) show it. Two things it does not do. The lock is
   released before the adapter is called, so it filters and does not exclude: two runs can still send the same dispatch
   (delivery is at-least-once, as it was). And the send stage still reads the dispatches of every tenant the session can
   see, not only the one the run names (rule 3, TRZ-200): a tenant the session is refused on can fill a channel's window of
   `sendBatchPerChannel` rows with dispatches the pass will not send, and keep the session's own behind them. The reporting projection routes were never in this case: each
   projector raises `42501` on an INSERT before it returns (the full refresh's orphan DELETEs run first, are hidden and
   silent, and roll back with it), so a refused seat gets HTTP 500, measured. Nor were the other two stages of the outbox
   run: for a seat the gate refuses, the claim finds no outbox row and the finalise step finds no pre-alert, measured.

A row's `account_id` still decides WHICH tenant; the gate decides whether the caller may do that KIND of
write at all. Neither can say which COLUMN: a seat that holds the permission can still write every column
of a row it can see. That is what triggers are for: **an issued customer invoice is sealed** (dom121). Once
`status = 'issued'` its row, its lines and its deletion are refused by a trigger for every role including the
table owner (`FN013` change, `FN014` delete), except `last_modified` and a first `irn`. The way to correct an
issued invoice is a credit note, never an edit. A third thing no policy can say is a table PRIVILEGE: section 2.3.

### 2.3 What a policy cannot govern · table privileges (TRZ-095, dom129)

A policy decides which ROWS a statement may touch. Some table privileges never reach a policy, and the first one
the programme closes is **TRUNCATE**: it empties a table in one statement, row level security does not apply to it,
and so no tenant policy and no restrictive write gate can refuse it where a role holds it. The rule:

1. **`anon` and `authenticated` hold no TRUNCATE on any domestic table.** dom129 revokes it on all 62 tables that the
   migrations dom000 to dom127 create, one plain statement each:
   `revoke truncate on table public.<t> from anon, authenticated;`. A search of the migrations, the services and the
   scripts found no statement that issues a TRUNCATE as either role. `service_role`, the server-side key, is not
   asked about.
2. **A new domestic table carries its own revoke**, a plain statement in the migration that creates it, below the
   `create table`. A clean room builds with no default privileges on tables, so it shows a new table holding
   nothing, while a project whose default privileges grant everything on new tables would give that table TRUNCATE
   (measured in a scratch database that simulates those defaults: 62 of 62 tables for each role before dom129, 0 of
   62 after). The revoke belongs to the table it was issued on, not to its name: a table that is removed and made
   again, or rebuilt under another name and renamed into place, is a new table with the project's defaults, and
   carries the revoke again.
3. **A census keeps it true**, in `packages/domain/tests/writeGates.integration.test.ts`. One test asks the database
   whether either role holds the privilege on any domestic table by any path (a direct grant, PUBLIC, an inherited
   role) and shows that its probe can find one before its silence is trusted. The other reads the domestic migrations
   in filename order, the order a database applies them, and requires every domestic table to have the revoke from
   both roles on record **since the table was last made**; it names the table that does not. It follows four plain
   statements: `create table` (also `create unlogged table`, the name written `t`, `public.t` or `"public"."t"`) starts
   a table's record again, and so does `create table if not exists`, because the text cannot say whether the table was
   already there, so it asks for one more revoke line; `drop table` ends the record; `alter table ... rename to` carries
   it to the new name; and a revoke adds to it. So a revoke from before the table was last made does not count, and
   neither does one above the new `create table` in the same migration. Fixtures in the same file write scratch
   migrations to a temporary directory and show each case; where the answer differs from the rule the test had before
   (a revoke counted from any migration, whatever its position) they pin that too. The clean room cannot show a missing
   revoke on a rebuilt table, because it sets no default privileges, so this test is the only automated check on one.
   It reads statements as text, so one inside a function body or a string counts as if it ran, and it does not see a
   migration whose filename lacks `_dom###_`, a name built at run time (`format` with `EXECUTE`) or
   `alter table ... set schema`. A scan of every migration with comments removed (18 Oct 2026) finds no statement that
   removes or renames a domestic table.

**Since dom191 (TRZ-095, 30 Nov 2026)** neither `anon` nor `authenticated` holds `TRUNCATE`, `REFERENCES` or `TRIGGER`
on any table or view in `public`, by any path, in a built clean room. dom191 withdrew `REFERENCES` and `TRIGGER` on the
66 domestic tables from both roles (held under a hosted project's default privileges only) and all three from
`authenticated` on the five platform tables named below, which keep SELECT, INSERT, UPDATE and DELETE.
`migrations/tests/sec_unscoped_table_privileges.test.sql` asserts it and fails by name on any of the three restored.
What still stays open is the default privileges themselves (a decision for the founder: a table created later can
arrive holding the three, and the census names it), and `anon`'s USAGE and SELECT on six public sequences, which come
from the clean-room harness (`cleanroom-verify.sh` step 5), not from a migration. The paragraph below is the record as
it stood before dom191.

**Not covered here before dom191, each one a decision.** `REFERENCES` and `TRIGGER`, the two other table
privileges that row security does not govern: held on none of the 63 domestic tables in a clean room (62 that dom129 covers, and `job_number_counters`, measured on a
clean-room build on 14 Nov 2026), and held on all 62 that dom129 covers under the simulated defaults. `job_number_counters` was
not measured under those defaults: dom139 grants select, insert, update and delete and revokes only TRUNCATE, so under the
same defaults it would hold both as well, which makes it 63 of 63. The default privileges themselves: changing them would apply to every table the migration role
creates, platform tables included, and the reverse generator does not track it. The platform tables: in a built
clean room `authenticated` holds TRUNCATE, REFERENCES and TRIGGER on five of them (`discrepancy_resolutions` and
`invoice_comments` through platform migration 20250616120004; `user_preferences`, `user_dashboard_widgets` and
`customer_email_preferences` through `grant all` in 20250708120001 and 20250724230831). `anon` held all seven table
privileges on the first two through 20250616120004 until `dom188` (TRZ-095, 24 Nov 2026) revoked them; since then, in
a built clean room, it holds SELECT on `blog_posts` and nothing else in `public`, which
`migrations/tests/sec_anon_table_privileges.test.sql` asserts. That holds for the clean room only. On a local Supabase
stack `anon` holds SELECT on most relations in `public` through the default privileges of `postgres` and
`supabase_admin` (271 measured on 24 Nov 2026), and is kept out only because it has no USAGE on the schema. **The hosted project has not been read**, so
whether any hosted table holds TRUNCATE today is not known; the read-only statement that answers it is in the dom129
header.

### 2.4 Who is on the other side of the transaction · outside-party containment (TRZ-SEC, dom150 and dom151)

The four-policy template asks whether the caller belongs to the account, and `has_role_on_account` answers true for ANY role. The
platform seats `customer`, `vendor`, `partner` and `subcontractor` (and the `shipper_*` roles) on an LSP's own account (the "Invite
customer" action does it). That seat is intended for the PLATFORM tables and is not forbidden here: no platform policy, trigger or
`role_permissions` row was changed. For a DOMESTIC table it is a hole, because the permission gates of section 2.2 and the
dom064/dom084/dom102/dom113 read gates key on a permission and the outside roles hold finance-looking ones (`customer` holds
`invoices.create`). Measured before dom150, on the 49 tenant tables that then existed (dom139 has since added `job_number_counters`, the 50th): a `customer` seat reached 44 of them and wrote 16 of them. The rule:

1. **Every domestic table that carries `account_id` has one restrictive policy per command that has a permissive policy**, named
   `<table>_outside_party_select|insert|update|delete`, `as restrictive ... to authenticated`, expression exactly
   `not (account_id = any ((select public.trz_outside_party_accounts())::uuid[]))` (UPDATE has the same in `with check`). The array is an
   uncorrelated InitPlan, computed once per statement; a per-row function call instead measured 4 times slower on a 200,000-row scan.
   A command nobody can perform (an append-only table's update and delete, a table with no delete policy) gets none, as section 2 says. The names do not contain `_write_gate_`:
   the policy is a statement about who the caller IS on the account, not what the caller may DO, and
   `writeGates.integration.test.ts` ignores it by name when it asks whether a table is gated.
2. **"Outside" is `public.trz_outside_party_role` (dom080) and nothing else**: customer, vendor, partner, subcontractor and the five
   `shipper_*` roles, the set `trz_invite_member` already refuses to seat on an operator's account (ADR-013). `trz_outside_party_accounts()`
   (security definer, so a session failing the MFA policy on `accounts_memberships` cannot read an empty list and fail open) returns the
   accounts on which the caller holds one of those roles, and `trz_is_outside_party(account)` is its scalar form for a function. The
   caller's own personal account is never outside. `member` and the `invoice_*`
   roles are NOT in the set: that is a decision, not an omission (see the dom150 header).
3. **What is not contained, and why**: the seven `portal_*` tables (keyed on the CUSTOMER's account, the surface a customer is meant to
   read, written only by a definer function), the five global reference tables with no `account_id`, and `trz_mawb_write_ticket` (no
   RLS and no grant, by design, dom089). `outsidePartyContainment.integration.test.ts` carries the list with the reasons and fails if an
   entry rots.
4. **A new domestic table with an `account_id` carries its own containment policies** in the migration that creates it, written like
   dom150's generated block. Two censuses keep it true: `outsidePartyContainment.integration.test.ts` derives the tables from the
   migrations and names a table that lacks them, and `migrations/tests/sec_outside_party_seat.test.sql` runs every statement as one seat
   per outside role, with a staff control beside each refusal.
5. **A policy does not govern a `security definer` function.** A definer function that decides "is the caller staff here" must not
   take a bare `has_role_on_account`, nor a permission set an outside role holds, for the answer. The 36 domestic definer functions
   callable by `authenticated` were probed for exactly that and two were found and closed: `portal_is_lsp_staff` (dom151; it let a
   `customer` seat on the LSP account read the LSP's whole customer list through `refresh_portal_projection_for_lsp`) and
   `trz_persona_role_drift` (dom152; it gated on `members.manage` through `trz_require_any`). The rest either name no permission an
   outside role holds or go through `trz_require_membership_admin`, which refuses an outside role first. A new definer gate takes the
   same care, and `dom151` names only objects that outlive `dom150` so that reversing one does not strand the other.
6. **Residual invitation path, narrowed by dom135, still needing a platform decision.** The platform's `invitations_update` policy
   used to admit `invites.manage and (is_cross_account_type_invitation(...) or has_more_elevated_role(...))`, which let an outside seat
   holding `invites.manage` (`shipper_account_manager`, `shipper_procurement_manager`) or a `member` seat re-role a pending
   invitation straight to `lsp_owner`. **That path is closed on this tree by dom135**: the policy now requires `invites.manage` and
   that the caller out-ranks or equals both the current and the new role, refuses a new role that `trz_outside_party_grant_refused`
   names (the dom080 set; a shipper account's own `shipper_*` roles are the one exemption), refuses `owner` unless the caller is the
   account's primary owner (`trz_owner_grant_refused`), and has no cross-account exception; `checkInvitationPermissions` in
   `team-invitations-server-actions.ts` asks the same two functions. What dom135 does not close, measured on a built database of
   this tree (a pending `lsp_driver` invitation, one seat per case, rolled back): the gates compare rank, not permission sets (dom135
   known residual 1), so a `shipper_account_manager` seat (level 19) is refused `lsp_owner`, `lsp_operations_manager`, `customer` and
   `owner` but still admitted to re-role to `lsp_airport_staff` and `lsp_delivery_staff` (levels 26 and 27; `lsp_driver`, level 25,
   is open by the same rule and the same code), and a `member` seat (level 2, not contained by decision) is still admitted to
   `lsp_owner`, `lsp_operations_manager`, `lsp_airport_staff` and `shipper_auditor`,
   refused `customer` and `owner` (the cases run). And the `shipper_*` exemption reads `accounts.account_type` (dom135 known residual 2): an
   operator account left at the default `'shipper'` does not refuse a `shipper_*` role as a new invitation role until TRZ-318's
   backfill. The person who accepts is staff, not an outside party, so nothing in sections 2.2 or 2.4 applies to them. Reach of the
   seat so obtained on PRODUCTION GRANTS (no census lifts), over the 49 tenant tables that existed before dom139 added
   `job_number_counters` (a role holding `shipments.manage` reaches that one too, so each number can be one higher), select / insert /
   update / delete, WHERE form: `lsp_owner` 49 / 47 / 44 / 41, `lsp_operations_manager` 48 / 30 / 29 / 27, `lsp_driver` 24 / 5 / 4 / 2,
   `lsp_airport_staff` 24 / 4 / 5 / 2, `lsp_delivery_staff` 24 / 6 / 5 / 3. (With the in-transaction lifts of
   `sec_outside_party_seat.test.sql`, which grant `field_personas` its missing privileges and drop `customer_tax_identities`' `no_hard_delete`
   policy, `lsp_owner` is 49 / 48 / 45 / 43.) The domestic membership definers already refuse every outside role. The remaining decision
   is the platform's: compare roles by party and by permission set, not by level number alone.

## 3. The tenant-leading index rule

Every index on a tenant-scoped table leads with `account_id`. Never `(status)` alone.

```sql
create index on public.house_records (account_id, status, created_at);
create unique index on public.house_records (account_id, lr_number);
```

**Why this is not optional:** doc `03` §8 records a real incident · a UUID primary key with
`ORDER BY id` under RLS went quadratic, produced an 8-second timeout, and returned **silently
empty results** rather than an error. A tenant-leading composite index is what the RLS planner
needs to stay on the fast path.

**A gap already present in the export, worth fixing when this table is next touched, not
required for this task:** `rate_card_weight_brackets` has `idx_weight_brackets_charge` and
`idx_weight_brackets_account` as two separate single-column indexes rather than one composite
`(account_id, charge_id)` index. It still enforces RLS correctly · the account-only index gives
the planner a filter path · but it does not follow the leading-column rule as written. Flagged,
not fixed, by this task.

## 4. Helper function roster

| Helper | Purpose | Present in export? |
|---|---|---|
| `has_role_on_account(account_id)` | User holds any role on the target team account | Yes · 68 migration files reference it (grep, 22 Aug 2026) |
| `has_permission(user_id, account_id, permission)` | Fine-grained permission check within a role | Yes · 81 files |
| `is_account_owner(account_id)` | User is the account's owner, not just a member | Yes · 18 files |

(Doc `05` §6.0 reports 87/55/47 for the same three helpers; that count was taken against distinct
policy *usages*, this one against distinct *files* · different denominators, same conclusion: all
three are real, proven-in-production helpers, not aspirational.)

Use `has_role_on_account` for the standard four-verb template above. Reach for `has_permission`
only when a table needs finer-grained control than "any role on the account" (for example, an
approval-workflow table where only certain roles may transition status) · evidenced pattern in
`rate_card_approvals` and the charge-template versioning migrations. Reach for `is_account_owner`
only where a business rule specifically restricts an action to the owner (a small minority of
policies in the export).

## 5. Global reference data · the one legitimate exception

Tables like `currencies`, `countries`, `units_of_measurement`, and `weight_breaks` carry **no**
`account_id` and use a single permissive read policy instead:

```sql
CREATE POLICY "weight_breaks_read" ON public.weight_breaks
    FOR SELECT TO authenticated USING (true);
```

(Verbatim from `apps/web/supabase/migrations/20250713120000_rate_card_transport_mode_phase1.sql`,
lines 50–52.) This is correct **only** for data with no per-tenant variation · a breakpoint label
like `+45` or a currency code like `INR` means the same thing for every account. The moment a
table stores a business fact that differs by tenant (a rate, a rule, a record of what happened),
it needs the four-verb template in §2, not this shortcut. See `rate-card-delta-spec.md` §3 for a
worked case of this exact distinction.

## 6. Worked example · a new table from the Migration 2 blueprint

`drivers` (doc `05` §6.2), written to the full convention:

```sql
create table public.drivers (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    full_name text not null,
    phone text,
    licence_number text,
    user_id uuid references auth.users(id),  -- nullable: a driver may have no login
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null
);

alter table public.drivers enable row level security;

CREATE POLICY "drivers_select_policy" ON public.drivers
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

CREATE POLICY "drivers_insert_policy" ON public.drivers
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

CREATE POLICY "drivers_update_policy" ON public.drivers
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

CREATE POLICY "drivers_delete_policy" ON public.drivers
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

create index on public.drivers (account_id, full_name);
create unique index on public.drivers (account_id, licence_number)
    where licence_number is not null;
```

Every element traces to a cited source: column shape (§1, doc `05` §6.0), policy text (§2, grepped
match above), tenant-leading index (§3, doc `03` §8 incident).

---

## Boundary

This document encodes no answer to any open client question (`Q-04`…`Q-12`). It is purely a
structural convention · how any table gets isolated · and applies identically regardless of how
`Q-04` (LR grain) or `Q-05` (LR↔master-shipment cardinality) are eventually resolved.

## Grants · learned 22 Aug

RLS **filters rows on top of table privileges; it does not replace them.** Every new table needs,
after its policies:

```sql
grant select, insert, update, delete on table public.<table> to authenticated, service_role;
revoke truncate on table public.<table> from anon, authenticated;
```

Without the grant the authenticated role gets `permission denied` before RLS is consulted. The gap
survived four migrations here because acceptance tests ran as superuser · always test as
`set_config('role','authenticated',true)` plus a JWT claim. The platform itself has 34 tables in
this state (`SEC-finding-missing-grants.md`).

The revoke is the other direction (TRZ-095, section 2.3): TRUNCATE is a table privilege that RLS does not
filter, and the census fails by name for a domestic table that has no such statement on record since the
table was last made (a table that is removed and made again needs the revoke again).
