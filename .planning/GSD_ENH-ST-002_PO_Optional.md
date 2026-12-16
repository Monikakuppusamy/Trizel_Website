# GSD Milestone Spec — v1.12 ENH-ST-002 PO Optional on Shipment Upload

## Identity

- **Milestone:** v1.12
- **Phase:** 43
- **Feature:** ENH-ST-002 — PO Optional on Shipment Upload with Unmatched/No PO States, Mapping View, and Auto-Link
- **Branch:** `feat/v1.12-enh-st-002-po-optional` (new branch off `develop`)
- **Target deadline:** Tuesday 05 May 2026 (Melbourne time) = Monday 04 May 2026 (Frisco CDT)
- **Spec source:** Nagi's Notion spec v1.1 (19 Apr 2026, amended 01 May 2026)
- **Acceptance criteria:** ENH-ST-002_Checklist.docx — 35 items across 7 sections

---

## Problem Statement

When DSV (or any LSP) submits a shipment milestone report via CSV upload, the system validates every PO number in the file against existing records in `purchase_orders`. If a PO is not found, the row errors with "PO not found in system" and is rejected.

In testing: **37 rows uploaded, 37 errors. Zero rows imported.**

Root cause: The current hard-reject logic at `upload-actions.ts:362–373` treats a missing PO as a fatal error. It must be replaced with a graceful fallback that imports the row in a flagged state and queues it for manual or automatic resolution.

---

## What Phase 42 Already Built (Do NOT re-implement)

Phase 42 (v1.11) built the following — GSD must treat these as existing infrastructure:

| Item | Status |
|---|---|
| `trg_purchase_orders_auto_link_shipments` trigger (schema 78) | ✅ Exists |
| `kit.normalize_po_number(text)` IMMUTABLE helper | ✅ Exists |
| `po_shipment_links` table | ✅ Exists |
| Additive RLS: `po_shipment_links_insert` policy with `can_manage_shipments` OR clause | ✅ Exists |
| Upload parser UPSERT path (creates new shipment when PO found) | ✅ Exists |

**What Phase 42 did NOT implement (this is the scope of Phase 43):**

- `shipments.po_number` is still `NOT NULL` — needs to become nullable
- `raw_po_reference TEXT` staging column does not exist on shipments
- Upload parser still hard-rejects rows when PO field is blank (No PO state)
- Upload parser still hard-rejects rows when PO provided but not in system (Unmatched state)
- No UI pills for Unmatched / No PO states
- No mapping/resolution view
- No notifications for Unmatched / No PO import events
- Auto-link on PO batch upload (Section 4.6) not implemented

---

## Full Spec — ENH-ST-002 v1.1 (Nagi, 01 May 2026)

### Section 4.1 — Two Distinct Unresolved States

When a shipment row cannot be matched to a PO, two separate scenarios must be handled:

| Scenario | LSP Action | System State | Display Label | Pill Colour |
|---|---|---|---|---|
| LSP provides a PO number but it does not exist in the system | Submitted a reference | **Unmatched** | `Unmatched` | 🟡 Amber |
| LSP leaves PO field blank | No reference provided | **No PO** | `No PO` | ⚫ Grey |

> **Critical:** The raw PO reference provided by the LSP in the Unmatched scenario must be stored in `raw_po_reference` — do not discard it. Lovisa needs to see what the forwarder submitted in order to perform the mapping.

### Section 4.2 — Import Behaviour

- Shipment rows in **Unmatched** or **No PO** state must still be imported successfully
- They must appear in the Shipment Tracking view immediately after upload
- They must **never** be blocked or silently dropped
- The PO column on the tracking view displays the pill label (`Unmatched` / `No PO`) in place of the PO number

### Section 4.3 — PO Mapping / Resolution View

A dedicated view (suggested: Shipments → Unmatched POs, or surfaced under At Risk) where Lovisa can:

1. See all shipment rows currently in `Unmatched` or `No PO` state
2. View the raw PO reference submitted by the LSP (for Unmatched rows)
3. Search their loaded PO list and assign the correct PO
4. Confirm the mapping → shipment record updated, status resolved, pill removed

### Section 4.4 — Notification Trigger

When a shipment row is imported in `Unmatched` or `No PO` state, trigger:
- An in-app notification to the Lovisa admin prompting them to resolve the mapping
- An email notification (per ADDM1-R4 framework)

This creates a data maintenance loop — Lovisa is automatically prompted to keep their PO list current whenever the LSP submits data that can't be matched.

### Section 4.5 — Schema Notes

The `po_status` flag distinguishes resolved vs unresolved states:
- `Matched` — PO exists and is linked to a shipment
- `Unmatched` — PO reference received from LSP but not in system
- `No PO` — no reference provided

Schema changes required:
1. `shipments.po_number` → drop NOT NULL constraint (make nullable)
2. Add `raw_po_reference TEXT` staging column on shipments (or container record — GSD to confirm via codebase research)

### Section 4.6 — Auto-Link on Customer PO Batch Upload (Added v1.1 — 01 May 2026)

**Trigger:** Any successful ENH-ST-001 PO batch upload by Lovisa.

**Matching logic — run automatically after each PO upload:**

- For rows in **Unmatched** state: attempt to match the stored `raw_po_reference` against newly uploaded `po_number` values. If a match is found → link the shipment, clear the Unmatched state, remove the pill.
- For rows in **No PO** state: attempt to match against the incoming PO records using Container Number or HBL Number as the secondary join key (where those fields exist on both the shipment row and the PO record).
- A **confident match** requires a single, unambiguous result. If multiple POs could apply, do not auto-link — surface for manual resolution via the 4.3 mapping view instead.

**Outcome after auto-link attempt:**
- Success → pill removed, shipment linked to PO, status updated to `Matched`. No manual action required.
- No confident match → row remains in `Unmatched` or `No PO` state. Manual fallback via 4.3 applies.

**Design Rule:** Auto-link must never create ambiguous or incorrect links. When in doubt, surface for manual resolution — do not guess.

---

## Acceptance Criteria (35 items — ENH-ST-002_Checklist.docx)

### 1 — Schema
- [ ] Drop NOT NULL on `shipments.po_number`
- [ ] Add `raw_po_reference TEXT` staging column
- [ ] Migration pushed to Dev
- [ ] Migration pushed to QA
- [ ] Migration pushed to Prod

### 2 — Upload Parser
- [ ] Blank PO field → imports as 'No PO' state (never rejected)
- [ ] PO reference provided but not in system → imports as 'Unmatched' state
- [ ] Raw LSP PO reference stored in `raw_po_reference` column
- [ ] No row ever blocked or dropped regardless of PO state
- [ ] 9/9 Vitest tests green after changes

### 3 — UI Pills
- [ ] Grey 'No PO' pill shown on Shipment List
- [ ] Grey 'No PO' pill shown on Shipment Detail
- [ ] Amber 'Unmatched' pill shown on Shipment List
- [ ] Amber 'Unmatched' pill shown on Shipment Detail
- [ ] Raw PO reference displayed alongside Unmatched pill

### 4 — Mapping / Resolution View
- [ ] View accessible from Shipments nav (Unmatched POs)
- [ ] Shows all shipments in Unmatched or No PO state
- [ ] Raw LSP reference visible for Unmatched rows
- [ ] Admin can search PO list and assign correct PO
- [ ] Confirm mapping → shipment updated, pill removed, status resolved

### 5 — Notifications
- [ ] In-app notification fires when shipment imports in Unmatched state
- [ ] In-app notification fires when shipment imports in No PO state
- [ ] Email notification sent to Lovisa admin on Unmatched/No PO import

### 6 — Auto-Link on PO Batch Upload
- [ ] On PO upload: auto-match Unmatched rows via `raw_po_reference` vs `po_number`
- [ ] On PO upload: auto-match No PO rows via Container Number or HBL Number
- [ ] Confident single match → auto-link, pill removed, status = Matched
- [ ] Ambiguous match → surface in mapping view, no auto-link
- [ ] Auto-link never creates incorrect or ambiguous links

### 7 — Test & Deploy
- [ ] Local UAT — upload with valid PO (happy path)
- [ ] Local UAT — upload with Unmatched PO (amber pill visible)
- [ ] Local UAT — upload with blank PO (grey pill visible)
- [ ] Local UAT — mapping view: assign PO, confirm pill removed
- [ ] Local UAT — upload new PO batch, confirm auto-link fires
- [ ] Push to Dev → smoke test
- [ ] Push to QA → Nagi UAT
- [ ] Push to Prod
- [ ] Run `/gsd-verify-work 43`
- [ ] Run `/gsd-complete-milestone v1.12`

---

## Key Constraints for GSD

1. **Never re-implement Phase 42 work.** The trigger, normalize helper, RLS clause, and po_shipment_links table already exist. Do not touch them unless a specific bug is found.
2. **Schema changes go through the migration pipeline.** local → Dev → QA → Prod. No exceptions per Rule 3.
3. **Upload parser changes must not break the happy path.** All existing Vitest tests for upload-actions must remain green. Add new tests for Unmatched and No PO paths.
4. **Auto-link must be defensive.** Ambiguous matches surface for manual resolution — never guess.
5. **Notifications use the existing ADDM1-R4 framework** (configurable notification infrastructure). Do not build a parallel notification system.
6. **Branch:** `feat/v1.12-enh-st-002-po-optional` off `develop`. Push to origin before starting.

---

## How to Start in Claude Code

```bash
# Step 1 — create and push the branch
git checkout develop && git pull
git checkout -b feat/v1.12-enh-st-002-po-optional
git push -u origin feat/v1.12-enh-st-002-po-optional

# Step 2 — create the spec file
touch .planning/GSD_ENH-ST-002_PO_Optional.md
# paste the contents of this file into it

# Step 3 — in Claude Code after /clear:
```

```
New milestone v1.12, Phase 43. Spec file is at .planning/GSD_ENH-ST-002_PO_Optional.md. Branch feat/v1.12-enh-st-002-po-optional is already pushed to origin.
/gsd-new-milestone
```
