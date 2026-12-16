# Evidence · the tenant Settings screen and the supplier's own identity · 23 August 2026

TRZ-CFG (wave 7), `AT-PLTX-008`. Two halves of one idea: **Trizel is a product, not a Broekman
deployment.** Broekman is tenant one, and everything Broekman-specific that was a constant in code
was a thing tenant two could not have.

Each screenshot is paired with the Postgres rows behind it.

**How these were produced.** Working database `trizel_cleanroom_144122`, built from empty by the
clean-room's own steps (Supabase shim → 493 platform migrations → 48 domestic → grant bridge →
makerkit helpers → `scripts/seed-demo.sql`). Demo API on port 8799
(`packages/demo-api/routes/cfg.ts`), administration harness on
`packages/ui-harness/vite.admin.config.ts`. Every screen ran as an authenticated session with RLS in
force — never service-role.

> **A note on which harness these came from.** Four lanes were building at once and vite's default
> admin port, 5276, was already held by another lane, so this lane's harness auto-shifted to 5277.
> An earlier set of screenshots was discarded and retaken because a port cannot be assumed to be
> yours. The tell is the tab strip: this lane's harness has five tabs ending in **Settings** and no
> **People** tab. Same class of mistake as the contaminated clean-room log described at the end of
> this page.

**Reproduce:**

```bash
bash scripts/cleanroom-verify.sh                              # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8799 npx tsx packages/demo-api/server.ts
TRIZEL_PLT_API=http://127.0.0.1:8799 npx vite --config packages/ui-harness/vite.admin.config.ts
```

**Seats:** `deepa/board` (management, holds `tenant_settings.manage`), `priya/ops` (operations),
`raghav/ledger` (accounts), `ravi/pickup` (driver).

---

## The measurement this lane exists for

Two facts, both measured on a clean-room database before migrations 074-077 existed.

**1 · Any member of the account could rewrite the tenant's configuration.**
`public.tenant_config` (migration 002) carried the four-verb tenant-isolation template and nothing
else — `using (account_id = auth.uid() or public.has_role_on_account(account_id))` on select,
insert, update *and* delete. `has_role_on_account` is true for any membership. So the driver `ravi`,
from a handset, could

```sql
update public.tenant_config set value = '1'::jsonb
 where key = 'volumetric_divisor.AIR_A2A';
```

and move every chargeable weight in the tenant. Migration 064 closed the equivalent hole for cost
and GP **rows**; nothing had closed it for the rows that decide what all the other rows *mean*.

**2 · The supplier's identity was ten literals in a demo seed.**
`scripts/seed-demo-fin.sql` lines 125-136 inserted `supplier.legal_name`, `supplier.gstin`,
`supplier.pan`, `supplier.cin` and six more directly into `tenant_config`, for one account. A second
tenant received divisors (`seed_default_tenant_config`, migration 004) and finance policy
(`seed_default_finance_config`, migration 011), because those are **functions shipped in
migrations** — and received nothing at all for the block that goes at the top of every document it
prints.

And the red banner that keeps an invented GSTIN off a real-looking invoice was gated on
`supplier.identifiers_verified` **alone**, a boolean with no relationship to the stored values.
Setting it true removed the strip from a document still carrying `33AAACB0000B1Z9`. One flag, one
click, no warning.

---

## 01 · The Settings screen · `01-settings-registry.png`

Signed in as `deepa` (`lsp_management`). Seven groups, 41 registered keys, rendered from the
registry — there is no list of keys anywhere in `Settings.tsx`.

| Behind it | Value |
|---|---|
| `select count(*) from public.tenant_config where account_id = broekman` | **36** |
| ...of which `key like 'customer:%'` (per-customer overrides) | **1** |
| registered keys assembled by `packages/domain/src/settingsConfig.ts` | **41** |
| still on the product default (no stored row) | **6** |
| stored but **unregistered** | **0** |

The groups are the answer to *what would tenant two need to set here on day one?* — **Supplier
identity** (13), **Invoicing and GST** (11), **Weights** (7), **Numbering** (3), **Notifications**
(3), **Operations board** (3), **LR options** (1). Each is something tenant two cannot inherit from
Broekman.

**"0 stored but unregistered" is a result, not a default.** Listing the stored rows against the
assembled registry found three keys the product reads and no module declared —
`notifications.settings_owner` (read by `trz_set_notification_config` on every write, migration
065), `notifications.tenant_finance_contact` (read by `outboxProcessor.ts`) and the new
`supplier.identity_placeholder`. They are now registered in `settingsConfig.ts`, which is why the
count is zero. The section stays on the screen because the next undeclared key should be visible
the day it is added.

Each row shows **product default** or **set by this tenant** as different states, because they are
different facts. `lr.number_format` and the six volumetric divisors carry a `required` chip: they
are read with `getRequired`, so removing the stored row makes the caller throw rather than fall back.

---

## 02 · The supplier identity, as shipped · `02-supplier-verdict-default.png`

| Behind it | Value |
|---|---|
| `supplier.legal_name` | `Broekman Demo Logistics Private Limited` |
| `supplier.gstin` | `33AAACB0000B1Z9` |
| `supplier.pan` | `AAACB0000B` |
| `supplier.cin` | `U63090TN2026PTC000000` |
| `supplier.identifiers_verified` | `false` |
| `supplier.identity_placeholder` | the ten-field marker migration 076 writes |

**Every one of these is still invented, deliberately.** The values are byte-identical to the ten
that were in `seed-demo-fin.sql`; nothing here invented a "more realistic" number, because a
different invented GSTIN is *worse* than this one — this one is recorded as a placeholder and a new
one would not be. The founder supplies Broekman's real registrations; `docs/14` **ASM-11** names the
swap point.

What changed is where they come from: `public.seed_default_supplier_identity(account)`, a function
in a migration, alongside a `supplier.identity_placeholder` row recording *what this tenant shipped
with*. The other demo tenant now has its own letterhead from the same call:

```
Broekman Demo:   36 config rows, gstin=33AAACB0000B1Z9
Other LSP Demo:  31 config rows, gstin=33AAACB0000B1Z9
```

Both placeholders, both banners up. That is the correct day-one state for a tenant nobody has
configured yet, and before this lane the second row read `gstin=none`.

---

## 03 · The flag alone does not clear the banner · `03-banner-survives-the-flag.png`

**This is the screenshot the lane exists for.** `supplier.identifiers_verified` was set to `true`
**through the Settings screen itself**, and not one digit of the identity was changed.

| Behind it | Value |
|---|---|
| `supplier.identifiers_verified` | **`true`** |
| `supplier.gstin` | **`33AAACB0000B1Z9`** — unchanged |
| `trz_supplier_identity(...) ->> 'is_placeholder'` | **`true`** |
| `... ->> 'placeholder_fields'` | `["cin","gstin","legal_name","pan"]` |
| `... ->> 'show_placeholder_banner'` | **`true`** |
| `tenant_config.updated_by` on that row | `deepa` at `2026-08-23 15:10:33` |

The verdict chip reads **"Documents carry the placeholder banner"** with the confirmation flag
showing *yes*. Before migration 076 that same update took the red strip off a rendered tax invoice.

```
show_placeholder_banner  =  (not identifiers_verified)  OR  is_placeholder
```

Both halves are required, and `docConfig.ts`'s original argument is kept intact: the flag is still
necessary, because a value match alone would pass the moment somebody typed a *different* invented
number. Migration 076 adds the half that was missing.

The `updated_by` column is the other thing worth noting. It has existed since migration 002 and
**nothing in the build had ever written it** — every row carried NULL, and `updated_at` on an
updated row was whatever a caller remembered to set. Migration 074's trigger stamps both.

---

## 04 · The operations desk is refused · `04-ops-desk-refused.png`

Signed in as `priya` (`lsp_operations_manager`, 26 permissions, persona agrees). Four tabs are
open to her. **Settings is disabled**, titled *"Your role does not hold `tenant_settings.manage`"*.

| Behind it | Value |
|---|---|
| `priya` account_role | `lsp_operations_manager` |
| holds `tenant_settings.manage` | **`false`** |
| holds `settings.manage` | **`true`** |

That last pair is the finding this lane turned up, in one line.

**`settings.manage` is not a management-only permission.** Measured on the clean-room:

```sql
select role from public.role_permissions where permission::text = 'settings.manage';
```
```
invoice_admin · lsp_account_manager · lsp_management · lsp_operations_manager · lsp_owner
member · owner · shipper_account_manager · subcontractor · vendor
```

**Ten roles**, including `vendor` and `subcontractor` — counterparties — and the platform's generic
`member`. In this codebase it means "may touch account settings" in the broad Makerkit sense; one
platform migration even borrows it as a stand-in for invoice approval. A Settings screen gated on it
and labelled management-only would have been a decoration, however clearly it was labelled — the
same class of defect wave 6 found in the cost-visibility gate, where a name implied a boundary the
grant list did not enforce.

So migration 074 adds `tenant_settings.manage`, granted by 075 to exactly three roles — `owner`,
`lsp_owner`, `lsp_management`. Not the ops desk, not the account manager, not `member`. Reversible
in one row if Broekman says the supervisor seat should hold it; that is a decision about the seat,
not a change to this module.

The disabled tab is the courtesy. The refusal is the server's:

```
GET /cfg/settings   as priya  -> 403  "You need one of tenant_settings.manage on this
                                       account to read this account's configuration."
POST /cfg/settings  as ravi   -> 403  "You need one of tenant_settings.manage on this
                                       account to change lr.number_format."
```

and underneath that, migration 075's restrictive policies, which refuse the write even if a route
forgets to ask. `trz_tenant_settings` and `trz_set_tenant_config` are `SECURITY INVOKER` precisely
so that layer cannot be routed around.

---

## 05 · The document itself · `05-tax-invoice-with-flag-set.html`

Not a screenshot: the actual rendered tax invoice `BLIS/INV/26-27/09006`, pulled from
`GET /doc/invoices/:id/preview` as `raghav` (accounts) **while `supplier.identifiers_verified` was
`true`**. 18,584 bytes. Open it in a browser.

| Checked in the rendered HTML | Result |
|---|---|
| `placeholder-strip` element present | **yes** |
| diagonal `PLACEHOLDER IDENTIFIERS` watermark present | **yes** |
| headline | `PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT` |
| invented GSTIN `33AAACB0000B1Z9` on the page | **yes** |
| invented PAN `AAACB0000B` on the page | **yes** |

This is the whole point stated on the artifact that would actually get forwarded, filed, or handed
to an auditor. The document generator no longer reads the flag: `documentService.ts` calls
`public.trz_supplier_identity` and acts on `show_placeholder_banner`.

The same change removed a second, quieter defect. `documentService.letterhead()` built the supplier
block from a raw query listing eight `supplier.*` key names as string literals — a second, silent
registry of what a letterhead is made of, sitting beside the real one in `finConfig.ts` and free to
drift from it. There is now one.

---

## Proving the checks can fail

Rule 12: *before trusting any green, make it go red on purpose.* Every assertion below was broken
deliberately, the red output captured, and the break reverted.

**Four went red on their own first**, which is the best kind of evidence — the suite was written
before the code was believed, and it refused to agree with it:

| Assertion | What it caught |
|---|---|
| `ISO-07` | the test measured *invisibility* and called it *immutability* — a defect in the test |
| `WR-08` | the operations desk **could** write configuration → migration 074 exists because of this |
| `MEM-02` | `settings.manage` is held by ten roles |
| `AUD-04` | `now()` is the transaction timestamp, so "updated_at moved" could never fail inside pgTAP → the trigger stamps `clock_timestamp()` |

**Then four deliberate breaks:**

```
BREAK 1 · drop the restrictive UPDATE policy (the write gate itself)
  not ok 2  - ST-02: and there are exactly 3 RESTRICTIVE policies - insert, update, delete
  not ok 21 - WR-03: ...and the divisor is UNCHANGED. Before migration 075 this row would now read 1
  # Looks like you failed 2 tests of 53

BREAK 2 · revert the banner to the FLAG ALONE (the pre-076 behaviour)
  not ok 14 - ISO-04: ...and reports that account as not configured
  not ok 44 - BAN-02: and it names WHICH fields are still the placeholder
  not ok 46 - BAN-04: ...AND THE BANNER IS STILL THERE.
  not ok 51 - BAN-09: ...and reports itself unconfigured
  # Looks like you failed 4 tests of 53

BREAK 3 · seed function silently stops writing the placeholder MARKER
  not ok 6  - FX-01: seed_default_supplier_identity writes the 12 supplier rows
  not ok 8  - FX-03: the OTHER tenant gets its own identity from the same function
  not ok 44 - BAN-02 · not ok 46 - BAN-04
  # Looks like you failed 4 tests of 53

BREAK 4 · grant tenant_settings.manage to the OPS DESK
  not ok 26 - WR-08: the OPERATIONS MANAGER is refused too
  not ok 35 - MEM-01: exactly three roles hold tenant_settings.manage
  # Looks like you failed 2 tests of 53

BREAK 5 · drop a module registry from assembly (the screen stops being registry-driven)
  × carries every module registry, and loses none of them
    → OPS keys must all survive assembly into ALL_CONFIG_KEYS: expected [ 'lr.number_format', …(3) ] to deeply equal []
  × marks the keys that do NOT fall back to a default when removed
    → expected [ 'volumetric_divisor.AIR_A2A', …(5) ] to include 'lr.number_format'
    Tests  2 failed | 9 passed (11)
```

Each restored to green immediately after.

**And two censuses caught this lane before any of that.** The first clean-room run with
`routes/cfg.ts` in the tree failed twice without a line of test being written for it:

```
FAIL  buySideConfidentiality > every HTTP endpoint the demo API serves is classified
FAIL  pltNegativePaths       > every HTTP path the demo API serves is registered in trz_write_paths
```

A route landed and neither registry knew about it. Both are now updated — `/cfg/*`,
`/cfg/settings` and `/cfg/supplier-identity`, classified `staff` and registered with the permission
each one needs.

---

## One more finding, about the verification rather than the code

The first clean-room run of this lane reported **`domestic 46/46` · PASS** for a tree that has 48
domestic migrations, and the four this lane added were not among them. The suite list in that log
included `gst_customer_tax_identity.test.sql`, a file that does not exist in this worktree.

The cause was a **shared scratchpad directory across four concurrent lane agents**: two lanes wrote
a helper script under the same name, and one overwrote the other, so a run reported one lane's tree
into another lane's log. The result was discarded and the wrapper re-run with instrumentation that
records, in the same log as the verdict, which repository the script resolved and which migration
files were on disk when it started:

```
WRAPPER pwd=/Users/sr/projects/trizel-ai-cfg/domestic
WRAPPER TRIZEL_REPO=[unset]
WRAPPER dom on disk = 48
WRAPPER dom07x = ..._dom074_... ..._dom075_... ..._dom076_... ..._dom077_...
```

The general shape is the one rule 12 keeps finding: *a number that matches itself is not a check.*
`domok == domtotal` was true in the contaminated run because both came from the same wrong
directory. The tell that broke it was a **test filename that does not exist in this worktree** —
worth keeping as a standing check whenever lanes run in parallel.
