/*
 * Rollback for 20261202150000_charge_code_1027_generic_party.sql
 *
 * WARNING: this puts a third party's name back into the description of charge_code 1027 in public.charge_codes, shipped
 * reference data every tenant reads. Use it only to back out a deploy that broke a flow, and re-apply the migration
 * afterwards. It restores only a row that carries the wording the migration wrote.
 *
 * It is hand-written because domestic/scripts/generate-reverse.py reads only the domestic migrations (files named
 * *_dom###_*.sql) and this one is a platform migration.
 */
UPDATE public.charge_codes
SET description = 'Carrier SI handling, coordination with carriers to issue carrier BL at origin and release in destination, FCR or HBL issuance, coordination with vendor to collect, validate and send documents to Essity and Essity nominated broker in destination.'
WHERE charge_code = 1027
  AND description = 'Carrier SI handling, coordination with carriers to issue carrier BL at origin and release in destination, FCR or HBL issuance, coordination with vendor to collect, validate and send documents to the consignee and the consignee''s nominated broker in destination.';
