/*
 * Rollback for 20261116130000_rate_card_uploads.sql (TRZ-356)
 *
 * Removes the upload record, the per-card status, the bucket and the helper. The rate cards an upload built stay:
 * rate_card_upload_items.rate_card_id points at them, not the other way round. Files kept in the bucket are deleted
 * with it, so take a copy first if they are needed. The application code that writes these tables must be rolled
 * back first, or its uploads fail.
 */
drop policy if exists rate_card_uploads_storage_select on storage.objects;
drop policy if exists rate_card_uploads_storage_insert on storage.objects;
delete from storage.objects where bucket_id = 'rate-card-uploads';
delete from storage.buckets where id = 'rate-card-uploads';

drop table if exists public.rate_card_upload_items;
drop table if exists public.rate_card_uploads;
drop function if exists public.can_upload_rate_cards_to(uuid);
