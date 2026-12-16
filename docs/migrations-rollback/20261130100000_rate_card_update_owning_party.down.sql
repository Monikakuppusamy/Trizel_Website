/*
 * Rollback for 20261130100000_rate_card_update_owning_party.sql
 *
 * WARNING: this gives the update back to every seat clause 5 of "rate_cards_update" admits: any member of an LSP,
 * whatever its role (lsp_viewer and the field seats among them), can again rename, re-date, submit and archive any rate
 * card the LSP assigned to a customer or holds as a vendor, approved cards included. Use it only to back out a deploy
 * that broke a flow, and re-apply the migration afterwards.
 *
 * The column guard of 20261127150000 (TS-027) is not touched by the migration or by this rollback, so the accounts on a
 * card stay fixed for signed-in updates either way.
 *
 * It is hand-written because domestic/scripts/generate-reverse.py reads only the domestic migrations (files named
 * *_dom###_*.sql) and this one is a platform migration.
 */
DROP POLICY IF EXISTS "rate_cards_update_owning_party" ON public.rate_cards;
DROP FUNCTION IF EXISTS public.rate_card_party_may_edit(uuid);
