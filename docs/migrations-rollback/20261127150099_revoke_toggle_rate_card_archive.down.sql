/*
 * Rollback for 20261127150099_revoke_toggle_rate_card_archive.sql
 *
 * WARNING: this makes public.toggle_rate_card_archive(uuid, boolean) executable by every role again (PUBLIC, which
 * includes anon, and authenticated), as it was. In that state a signed-in holder of rate_cards.manage on an account
 * can set any card of the account to approved and active through it, whatever the card's status, without
 * rate_cards.approve. Use it only to back out a deploy that broke a flow, and re-apply the migration afterwards.
 *
 * It is hand-written because domestic/scripts/generate-reverse.py reads only the domestic migrations (files named
 * *_dom###_*.sql) and this one is a platform migration.
 */
ALTER FUNCTION public.toggle_rate_card_archive(uuid, boolean) RESET search_path;
GRANT EXECUTE ON FUNCTION public.toggle_rate_card_archive(uuid, boolean) TO PUBLIC, authenticated;
