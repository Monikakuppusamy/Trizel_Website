# Release Notes — Shipment & Rate Card Modules (30 Jun 2026)

**Modules:** Shipments, Rate Cards (exchange rates)
**Shipment work:** branch `fix/shipment-upload-bugs` (off `develop`) — *not yet merged*
**Rate-card work:** merged to `develop` via **PR #356**
**Status:** Code complete · typecheck + lint clean · unit tests passing (shipment suite 56) · pending deploy to dev

---

## Shipment Module

### 1. Upload groups by Shipment Number (HBL) — no more duplicates (ST-019)
A CSV lists **one row per container**, but one shipment can have **many containers**. Previously each row became a **separate shipment**, so a 3-container shipment turned into 3 duplicates — and re-uploading to update it failed with an **"Ambiguous PO Number"** error.

**Now:** rows with the same HBL become **one shipment with many containers**. Re-uploads update the existing shipment (no duplicates, no error). The real freight relationships are honoured: PO ↔ HBL many-to-many, MBL → HBL, HBL → containers.

### 2. Upload review/preview is now grouped by shipment
The upload preview was still showing **one line per CSV row**, so a multi-container shipment looked like several rows and a re-uploaded container showed as a false "change".

**Now:**
- **One preview line per shipment (HBL)**, listing its containers as a collection, with new containers flagged "(new)".
- Containers are no longer diffed as a single field (no more false "container changed").
- Summary cards count **shipments** (To Update / To Create), not rows. The header reads e.g. "82 rows → 48 shipments".
- The error reason (e.g. "Shipment Number (HBL) is required") now shows inline in the **Warnings / Errors** column instead of only on hover.

### 3. PO Number is now mandatory on upload
A row with a **blank PO** is now a hard error and won't import (same as a blank HBL). A PO that **is** entered but isn't on file yet still imports, flagged as **Unmatched**.

### 4. "Assigned To" (LSP / counterparty) on shipments
- **Auto-set on upload:** when an uploaded row links a PO an LSP has *accepted*, the shipment is assigned to that LSP automatically (instead of "Unassigned").
- **Manual editor:** "Assigned To" can be set from the Edit Shipment dialog.
- **Guarded by the PO's assignment state:** options are limited to the LSP(s) with a PO on the shipment; an accepted assignment is locked; if a matched PO isn't assigned yet, the user is told to assign the PO to an LSP first.

### 5. Correct containers from the shipment detail page
Because uploads only **add** containers (a re-upload can't fix a typo), the Containers section is now editable:
- **Add** a container (managers).
- **Rename** a container — fixes a wrongly-entered number (managers).
- **Remove** a container (account owner / admin).
All changes are recorded in the shipment **audit log**.

### 6. Template column reference fixed
The "Shipment Template Columns" table on the upload page now reflects the **actual** template — including MBL/MAWB, Origin Port and Destination Port — with correct Required flags (Shipment Number/HBL and PO Number are **Required**; the rest optional).

### Good to know (Shipments)
- **No database migration** for any of the above — existing tables and RLS only; normal application deploy.
- ST-019 affects **new uploads only**; any shipments already duplicated by the old behaviour are left as-is (separate cleanup if needed).
- Add/rename is available to managing parties (shipper or linked LSP); remove is account owner/admin only. Cancelled shipments remain read-only.

---

## Rate Card Module — agreed (custom) exchange rates now applied (Tier 1)

Two flows were ignoring an account's **agreed (custom) exchange rate** and using the market rate instead. Rate resolution now follows the intended **3-tier priority: account custom rate → live market rate (OXR) → fallback**.

- **Current Rates view** (rate-card detail): now applies the account's custom rate when showing live rates.
- **CSV rate-card upload:** amounts are now converted through the server exchange-rate service (custom rate first, live market rate fetched on a miss) instead of a direct DB read with a hardcoded fallback. Applied across all upload entry points.

**What you'll notice:** an account's agreed rate (e.g. a negotiated CNY→AUD) is used consistently both in the live Current Rates view and in the stored converted amount at upload; the system falls back to the market rate only when no custom rate exists.

### Good to know (Rate Cards)
- Already **merged to `develop`** (PR #356), verified locally and via tests.
- Held for a later pass (not in this release): partner-upload conversion, settings role-gating, deviation % across all currencies, and non-USD custom pairs on the USD pivot.

---

## Testing
- ✅ Shipment unit suite **56 passing**; typecheck + lint clean.
- ✅ Rate-card exchange-rate flows verified against the live app and DB (custom vs market, inactive/expired/deleted rates, async upload).
- ✅ Shipment upload manually verified with a real multi-container file (grouping, containers as a collection, per-shipment counts, blank-HBL/blank-PO errors, unmatched POs).

## Not included (separate follow-ups)
- Cleanup/merge of pre-existing duplicate shipments.
- Container-number format validation; US (MM/DD) vs DD/MM date disambiguation.
- Unlinking a wrongly-linked PO from a shipment (the container correction equivalent for POs).
- Rate-card gaps listed above (partner upload, role-gating, deviation %, non-USD custom pairs).
