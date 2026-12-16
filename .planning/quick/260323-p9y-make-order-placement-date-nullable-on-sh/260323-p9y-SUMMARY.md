---
quick_id: 260323-p9y
description: Make order_placement_date nullable on shipments table
date: 2026-03-23
status: complete
commit: 2f4ee0db
---

# Quick Task 260323-p9y: Summary

## What was done

1. Created migration `20260323231235_make_order_placement_date_nullable.sql` with:
   ```sql
   ALTER TABLE public.shipments ALTER COLUMN order_placement_date DROP NOT NULL;
   ```
2. Ran `--dry-run` against Dev (fdzlhlgcytfcmgyelgme) — passed
3. Applied migration to Dev — success
4. Committed and pushed branch `fix/order-placement-date-nullable`
5. Opened PR #112 into `develop` (not merged)

## PR

https://github.com/Malvin-SCM/trizel-ai/pull/112
