/*
 * Rollback for 20261127150000_guard_rate_card_approval_columns.sql
 *
 * WARNING: this removes the guard on public.rate_cards. After it runs, a signed-in user who
 * the UPDATE policies admit (any member of an LSP vendor account whatever the role, the holder of
 * rate_cards.manage on the card's account or on its vendor account, and the partner of a partner
 * card) can again write approval_status, is_active, approved_at, rejected_at, rejection_reason,
 * approval_notes and approval_type on a card, so a card can be marked approved and active with no
 * approver, and can be moved to another account_id; and a policy-admitted inserter can again
 * create a card that is already approved and active, in another account. Use it only to back out a deploy that broke a
 * signed-in flow (the submit of a draft card and the archive of an approved card are the only
 * signed-in updates of these columns, and every signed-in insert sends a draft), and re-apply the migration, or an equivalent, afterwards.
 *
 * The migration created three triggers and two functions and changed nothing else (no policy, no
 * grant, no column), so this restores the previous state exactly. It is hand-written because
 * domestic/scripts/generate-reverse.py reads only the domestic migrations (files named
 * *_dom###_*.sql) and this one is a platform migration.
 */
DROP TRIGGER IF EXISTS aa_rate_cards_guard_signed_in_update ON public.rate_cards;
DROP FUNCTION IF EXISTS public.rate_cards_guard_signed_in_update();
DROP TRIGGER IF EXISTS aa_rate_cards_guard_signed_in_insert ON public.rate_cards;
DROP TRIGGER IF EXISTS zz_rate_cards_guard_signed_in_insert ON public.rate_cards;
DROP FUNCTION IF EXISTS public.rate_cards_guard_signed_in_insert();
