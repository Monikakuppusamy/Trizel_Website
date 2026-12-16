# Release Notes — Shipment Upload HBL Grouping (26 Jun 2026)

**Ticket:** ST-019
**Branch:** `fix/shipment-upload-bugs` (commit `27224450`)
**Status:** Code complete · unit tests passing · manual testing in progress · **PR ready, pending deploy to dev**

## What changed (in simple terms)

When a shipment is uploaded via CSV, one shipment can have **many containers**, and a CSV lists **one row per container**. Previously the system created a **separate shipment for every row** — so a single shipment with 3 containers became 3 duplicate shipments. Worse, when the user later re-uploaded to update that shipment, the system couldn't tell which duplicate to update and showed an **"Ambiguous PO Number"** error, blocking the update entirely.

### Now
- Rows are **grouped by Shipment Number (HBL)** — all rows with the same HBL become **one shipment with many containers**.
- Each container is stored properly against the shipment.
- **Re-uploads update** the existing shipment (no duplicates, no "Ambiguous PO" error).
- A single PO that spans multiple shipments, and a single shipment carrying multiple POs, are both handled correctly (the real freight relationships: PO ↔ HBL many-to-many, MBL → HBL, HBL → containers).

## What you'll notice
- Uploading a multi-container shipment now creates **one** shipment, not duplicates.
- You can re-upload the same file to update milestones — it just updates, no error.
- Shipment Number (HBL) is now **required** in the upload (a row without it is flagged).

## Good to know
- Affects **new uploads only**. Shipments already duplicated by the old behaviour are left as-is (a separate cleanup, if needed).
- **No database migration** — the fix uses existing tables; it's a normal application deploy.

## Testing
- ✅ Unit tests updated + new grouping/multi-PO tests added — **38 passing**.
- ✅ Typecheck + lint clean.
- ✅ Manually verified locally: 3-row / 2-HBL upload → 2 shipments, containers attached, multiple POs linked, MBL linked; re-upload updates without duplicates.
- ⏳ **Next:** deploy to **dev**, manual re-test there, then promote.

## Not included (separate follow-ups)
- Cleanup/merge of pre-existing duplicate shipments.
- Container-number format validation.
- US (MM/DD) vs DD/MM date disambiguation.
- Showing the error reason in the Warnings column.
