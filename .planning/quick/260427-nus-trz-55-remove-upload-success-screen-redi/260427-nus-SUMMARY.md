---
id: 260427-nus
title: TRZ-55 — Remove upload success screen, redirect to PO list
status: complete
mode: quick
completed: 2026-04-27
branch: feat/trz13-multi-po-upload
commits:
  - 137be954
tags:
  - trz-55
  - po
  - upload
  - ux
---

# TRZ-55 — Remove PO upload success screen

UI/routing change. After clicking **Confirm Upload (X POs)** in the multi-PO upload flow, the user no longer sees the intermediate "Upload Complete" card. They are redirected immediately to `/home/{slug}/purchase-orders` with a toast surfacing the tally.

## File changes

| File | Change |
|---|---|
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` | Removed `'confirmed'` flowState branch, `uploadResult` state, `setUploadResult` calls. Added `useRouter` + toast on confirm-success, then `router.push(/home/{slug}/purchase-orders)`. Cleaned up unused `next/link` import. |
| `apps/web/public/locales/en/purchase-orders.json` | Removed dead `upload.confirmed.{title,counts,viewButton,errorsHeader_one,errorsHeader_other}` keys. Added `upload.toast.success` and `upload.toast.partialSuccess`. |

Net: **+26 / -106** lines.

## Behavior

- **Success path** (no per-PO errors): `toast.success("X created, Y updated.")` → redirect to PO list. The list page is revalidated by `revalidatePath('/home/[account]/purchase-orders')` inside `confirmPoUpload` (server action), so the destination renders fresh data immediately.
- **Partial-success path** (some POs failed to save): `toast.warning("X created, Y updated, Z failed.")` → redirect to PO list. The granular error list is no longer shown inline (per the task brief — success state removed entirely). If granular surfacing comes back as a requirement, the per-PO error list is still returned by the server action and can be wired into a sticky toast or detail page banner.
- **Forbidden / invalid input** (RPC rejects the request entirely): unchanged — `toast.error` and stay on the upload page (no redirect).

## Verification

- `pnpm --filter web typecheck`: zero new errors in `purchase-orders/`.
- Grep for orphaned references to removed keys / test selectors (`upload.confirmed.`, `po-confirmed`, `setUploadResult`, `uploadResult`): 0 hits anywhere in `apps/web/`.
- Tests under `purchase-orders/_components/__tests__/` and `_lib/server/__tests__/`: none referenced the removed success screen — no test changes needed.

## Out of scope

- No DB migrations (per brief).
- The server action `confirmPoUpload` continues to return `{ created, updated, errors[] }` unchanged — only the client renders the result differently.
