# AT-SVC-012 · the platform's document store and the domestic one · are they the same thing twice?

**23 August 2026 · TRZ-TEN lane · analysis, no code changed.**

The platform has a versioned polymorphic document store. The domestic module built its own. Nobody
had checked whether they should be one thing, so this is the check.

---

## The answer, first

**No. Leave them separate.** They are not one concept implemented twice; they answer two different
questions, and the schema shows it: their document vocabularies share exactly **one value out of
eighteen** (`other`), and neither codebase contains a single reference to the other's tables.

**But one thing genuinely is duplicated and should converge: where the bytes live.** The domestic
module holds document bytes in a `bytea` column. The platform already has a private Supabase Storage
bucket with policies, a path convention and signed-URL delivery, all working. Migration `010`'s own
comment says the `bytea` is temporary — *"production moves bytes to Supabase Storage and keeps this
as metadata"* — and that comment has not been revisited since `037` added five more columns to the
same bytea-bearing table. That is the convergence worth doing, and it is **not** a merge of two
tables. Cost is in §5.

---

## 1 · What each one is

| | Platform · `public.shipment_documents` | Domestic · `public.lr_documents` |
|---|---|---|
| Created by | `apps/web/supabase/migrations/20260310223740_create_shipment_documents.sql` ("Phase 14: Document Schema & Storage for R2 Document Management") | `domestic/migrations/sql/010_field_personas_documents.sql`, extended by `017`, `036`, `037` |
| Attached to | **polymorphic**: `entity_type` enum (`hbl`, `container`) + unenforced `entity_id uuid` | **not polymorphic**: `house_record_id uuid not null references public.house_records(id)` |
| Vocabulary | enum `shipment_document_type`, **11 values** (bill_of_lading … fumigation_certificate, other) + free-text `custom_type_label` when `= 'other'` | CHECK on `kind`, **7 values** (pod_photo, signature, other, lr, mawb, tax_invoice, credit_note). No free-text escape |
| Versioning | `version_number`, `status ∈ {active, superseded, deleted}`, `superseded_at`, `superseded_by_id` self-FK; partial unique index on `(entity_id, entity_type, document_type) where status = 'active'`. **Old versions stay as rows** | none. `operation_id` is a deterministic **UUIDv5** over `"{kind}:{house_record_id}"` and the write is `on conflict (operation_id) do update`, so **regeneration overwrites the bytes on the same row** |
| Provenance | none | `origin ∈ {uploaded, generated}`, `generated_at`, `document_number`, `render_version`, `source_invoice_id`, plus `check (origin <> 'generated' or (generated_at is not null and render_version is not null))` |
| Retirement | soft delete: `deleted_at`, `deleted_by`, `status = 'deleted'`; `authenticated` **holds a DELETE grant** (RLS narrows it to super admin) | **no DELETE grant and no DELETE policy at all**; `withdrawn_at` + `withdrawn_reason` revoke reachability while the bytes survive (a tax invoice is a statutory record) |
| Bytes | **Supabase Storage**, private bucket `shipment-documents`, 20 MiB limit, 8 MIME types, path `{account_id}/{entity_type}/{entity_id}/{ts}_{name}`; delivered as a 1-hour signed URL | **`bytes bytea not null`** in the row; delivered as raw bytes over HTTP |
| Who writes | uploads only. There is no renderer and no template anywhere in the platform | both. `documentService.ts` renders LR / AWB copy / tax invoice / credit note; POD photos arrive uploaded. `origin` discriminates, and an uploaded document **outranks** a generated one of the same kind |
| RLS | 7 policies: 4 same-account (`can_view_shipments` / `can_manage_shipments`, permission-based) + 3 cross-account "party" (shipper ↔ linked LSP) | 3 policies: select, insert, update, all `account_id = auth.uid() or has_role_on_account(account_id)`, membership-based |
| Customer read path | **none** | `portal_documents` (read model, 1 SELECT policy, no write grant) → `portal_document_bytes(uuid)`, SECURITY DEFINER, keyed on a *portal* id so an arbitrary `lr_documents` id cannot be named |
| Tests | **0**. No pgTAP, no e2e | **55 pgTAP assertions** (`doc_generated_documents.test.sql`) |
| ADR | none found | ADR-014 (document generation), referencing ADR-007 and ADR-013 |

Verified against the clean-room schema, not read off the migrations: 20 columns on
`shipment_documents`, 18 on `lr_documents`, policy counts 2/2/2/1 by verb vs 1/1/1/0, grants
`SELECT,INSERT,UPDATE,DELETE` vs `SELECT,INSERT,UPDATE`.

---

## 2 · The four differences that decide it

### 2.1 · `account_id` does not mean the same thing in each

This is the deepest one and it is the reason a merge is not a schema exercise.

- Platform: `account_id` is **the uploader's workspace account**, and that is load-bearing.
  `20260623055641_shipment_document_lsp_visibility.sql` exists precisely because a shipper and its
  linked LSP both upload into the same shipment, and which account owns the row is what separates
  "the shipper's copy" from "the LSP's copy". `visible_to_lsp` then lets the shipper hide one.
- Domestic: `account_id` is **always the carrier's**. The customer never holds a row here. That is
  ADR-013's whole argument: the customer holds no role on the carrier's account, so every
  LSP-owned table is already empty for that session before any policy is written.

A merged table has to pick one meaning. Picking "uploader" breaks the domestic isolation argument,
because a customer-uploaded document would then carry the customer's `account_id` inside a table the
carrier's policies own. Picking "carrier" breaks the platform's shipper/LSP distinction, which is a
shipped feature with a migration written to support it.

### 2.2 · Versioning answers opposite questions

The platform's model is *which upload is current, and what did it replace*. It keeps history as
extra rows and forward-links them.

The domestic model is *is this document reproducible, and does it still stand*. It keeps **no**
history — a regeneration overwrites bytes at the same `operation_id`, deliberately, so the customer's
existing link keeps working — and instead records `render_version` and `generated_at` so a document
rendered before a template fix can be found and re-rendered. Reachability is revoked with
`withdrawn_at` while the row survives.

Neither is a subset of the other. A generated document has no meaningful "version 3 supersedes
version 2": it is a function of the LR, and if the LR changed the old render was simply wrong.

### 2.3 · One is generated, one is uploaded, and the gap is opposite in each

The platform is upload-only: no renderer, no template, no `origin` column. The domestic module is
generation-first and, per ADR-014, **has no upload route at all** — the schema, the precedence rule
and the tests for an uploaded scan exist, the HTTP route does not.

So the two are complementary in capability, not competing. Merging them would not remove work; it
would move it.

### 2.4 · The vocabularies do not overlap

Eleven platform values, seven domestic ones, one value in common (`other`). The platform's are ocean
and customs paperwork (bill of lading, customs entry, fumigation certificate); the domestic ones are
Indian road-and-air operational and statutory documents (lorry receipt, MAWB copy, tax invoice,
credit note, POD photo).

The platform's is a **Postgres enum**. Migration `036` chose a CHECK over an enum explicitly,
*"because widening a check is reversible where dropping an enum value is not"*. Merging means adding
seven Indian domestic values to a platform enum permanently — an irreversible change to a shared type
in service of one tenant's vertical.

---

## 3 · What is genuinely duplicated

One thing: **byte custody and delivery.**

Both stores answer "give this person these bytes, and only if they may have them". The platform
answers it with a private bucket, four `storage.objects` policies, a path convention that encodes the
account, and a 1-hour signed URL. The domestic module answers it with a `bytea` column and an HTTP
handler that writes the bytes into the response.

The domestic answer is the weaker one, and its own migration says so. Concretely it costs:

- **Memory and connection time.** Every read materialises the whole document into the Postgres
  backend, then into Node, then into the response. A POD photo is fine; a scanned MAWB is not.
- **Backup weight.** Document bytes are in the primary's WAL and in every dump.
- **No size or type ceiling.** The platform enforces 20 MiB and 8 MIME types at the bucket. The
  domestic table enforces neither.
- **Two delivery models for one product.** `apps/web` already hands out signed URLs. The domestic
  module hands out response bodies. When `domestic/` becomes route handlers in `apps/web` — which is
  the stated destination for all of `packages/demo-api` — that difference becomes visible in one app.

---

## 4 · The options, and what each costs

### Option A · leave the tables separate, converge byte custody — **recommended**

`lr_documents` keeps its shape, its vocabulary, its provenance columns and its 55 assertions.
`bytes bytea` becomes `storage_path text`, pointing into a bucket that follows the platform's
existing convention.

What it takes:

| | |
|---|---|
| Migration | one, in a free range: add `storage_path text`, keep `byte_size`/`content_type`, drop `not null` from `bytes`, and a `check (bytes is not null or storage_path is not null)` so a row always has exactly one custody. **Wave 6b — this lane wrote no migration.** |
| Bucket | `create bucket` + 4 `storage.objects` policies mirroring the platform's, keyed on the same `split_part(name,'/',1)::uuid` account convention (`kit.get_storage_path_account_id` already exists and is granted) |
| Write path | `documentService.store()` uploads then upserts the path instead of the bytes. Its `on conflict … do update` and the `(xmax <> 0)` regenerated flag are unaffected |
| Read paths | two: `documentService.fetch()` (staff) and `public.portal_document_bytes()` (customer). The second is the harder one — it is a SECURITY DEFINER function returning `bytea`, and a signed URL cannot be minted from inside Postgres. It becomes a function that returns the *path* after the same authorisation checks, with the URL minted by the caller |
| Tests | `doc_generated_documents.test.sql` asserts `byte_size` and the literal bytes in DR-02/DR-03/UP-02. Those move to asserting the path and the metadata. Roughly 6 of 55 assertions change; the other 49 are about policies, provenance and the projection and are untouched |
| Migration window | existing rows need their bytes copied out to the bucket. In the demo there are none that matter; for Broekman go-live this must happen before the first real POD photo, not after |
| Estimate | **3–5 days**, one person, including the pgTAP updates and a clean-room run |

The one thing this option does **not** fix: the two stores still both exist, and a reader of the
schema still has to be told why. That is what this document is for, and §6 names the trigger that
would change the answer.

### Option B · merge `lr_documents` into `shipment_documents`

What it takes: add a `house_record` value to the `document_entity_type` enum and seven values to
`shipment_document_type` (both **irreversible** — a value cannot be dropped from a Postgres enum);
add all five provenance columns, both withdrawal columns and the reproducibility check; decide the
`account_id` meaning and accept whichever of §2.1's two breakages follows; rebuild
`portal_documents`, the binding trigger and `portal_document_bytes` against a polymorphic table with
no FK, which weakens the projection's argument that *"no foreign key points at an operational
table"*; re-prove all 55 assertions; and write the platform's **first** tests for
`shipment_documents`, because merging a tested store into an untested one otherwise loses the
coverage rather than sharing it.

**Estimate: 4–6 weeks**, and it lands the domestic vertical's vocabulary permanently inside a shared
platform enum. Not recommended.

### Option C · merge the other way

Not viable. `shipment_documents` is live: 11 table call sites and 4 storage call sites across
`apps/web`, behind five UI components on the shipment and container pages.

---

## 5 · What was measured, so it can be re-measured

Every claim above is from the repository or the clean-room database, not from a reading of intent.
The two "nothing found" results carry controls, per `feedback_verify_before_destructive_cleanup`:

| Claim | How | Result | Control |
|---|---|---|---|
| The two stores do not reference each other | `grep -rn shipment_documents domestic/` | **0 hits** | the same tree, `lr_documents` → **31 files** |
| " | `grep -rn 'lr_documents\|house_records' apps/web` | **0 hits** | the same tree, `shipment_documents` → **12 files** |
| `shipment_documents` has no pgTAP coverage | `grep -rl shipment_documents apps/web/supabase/tests` | **0 files** | `shipments` in the same directory → **6 files**, of 28 pgTAP files present |
| `shipment_documents` has no e2e coverage | `grep -rl 'shipment_documents\|shipment-documents' apps/e2e` | **0 files** | `shipment` in the same tree → **8 files** |
| The domestic module uses no Storage | `grep -rn 'storage\.' domestic/migrations/sql/` | **0 hits** | `storage.buckets` in the platform migrations → **10 hits**; and `storage.buckets` in the clean-room lists **8 buckets**, `shipment-documents` among them |
| Vocabulary overlap is one value | enum + CHECK read from the live schema | 11 and 7, sharing `other` | — |

Column lists, policy counts and grants in §1 were read from `pg_attribute`, `pg_policies` and
`information_schema.role_table_grants` on a clean-room database, not from the migration text.

---

## 6 · What would change the answer

Written down so this is a decision with an expiry rather than an opinion:

1. **A second domestic tenant that also uses the platform's ocean/air shipment module.** Today
   Broekman uses the domestic module and the platform's shipment surface is a different product
   surface. One customer needing documents that span both — a lorry receipt on the same shipment as a
   bill of lading — makes two stores a user-visible seam rather than an internal one.
2. **A statutory or audit requirement for immutable archived documents.** ADR-014 already names this
   as the trigger that would replace HTML-for-print with an archived PDF. The same requirement would
   make the platform's supersede-and-keep model the right one, and the domestic overwrite model
   wrong.
3. **An upload route landing in the domestic module.** ADR-014 records that there is none. The day
   one is written, the domestic store starts doing what the platform store already does, and the
   duplication becomes real rather than apparent. That is the moment to re-read this document.

Until one of those happens: two stores, one byte-custody mechanism, and this file as the reason.

---

## 7 · One thing found on the way, not part of the question

`apps/web/supabase/schemas/67-shipment-documents-core.sql`, `68-…-rls.sql` and `69-…-storage.sql`
are the platform's *declarative* schema for this table, and they have **drifted**:

| pattern | in `schemas/67-69` | in the migrations (control) |
|---|---|---|
| `visible_to_lsp` | **0** | 6 |
| `is_shipment_document_party` | **0** | 10 |
| `superseded_by_id` | 2 | 2 |

So the June 2026 party-access and LSP-visibility changes exist only as migrations, while the March
2026 shape is present in both — which is what makes it drift rather than a file nobody wrote.

`docs/BLK-05-declarative-schema-drift.md` is marked **RESOLVED on 22 August**. This is therefore a
*new* instance of the same class, appearing three weeks after the class was closed, which says the
thing that closed it was a sweep rather than a mechanism. Not this lane's task to fix; recorded
because it was found while reading, and a finding nobody writes down is a finding nobody has.
