-- =====================================================
-- Removes a third party's name from shipped reference data: public.charge_codes, charge_code 1027.
--
-- BEFORE
--   The seed in 20250708200000_seed_common_charge_codes.sql inserted charge_code 1027 ('Documentation Fee') with a
--   description that names a third party twice, in the sentence about sending documents to that party and its nominated
--   broker in destination. The name came from a rate card the seed was copied from and does not belong in reference data
--   every tenant reads.
--
-- WHAT THIS CHANGES
--   Rewrites the description of charge_code 1027 to the same wording with the party made generic: "the consignee and
--   the consignee's nominated broker in destination". Nothing else in the sentence changes.
--
--   Guarded, so it is safe to run on any database and to run twice: it touches only a row whose description still
--   contains the name as a whole word, matched without regard to case (so a word such as "necessity" never matches). Where the row is absent, or already reads the generic wording,
--   it updates nothing.
--
-- WHAT THIS DOES NOT DO
--   It does not edit the applied seed migration (applied databases hold it as is), does not change charge_name,
--   charge_display_name, segment or is_active, does not touch any other charge code, and does not touch rate cards,
--   invoices or any tenant data that may have copied the old description.
-- =====================================================

UPDATE public.charge_codes
SET description = 'Carrier SI handling, coordination with carriers to issue carrier BL at origin and release in destination, FCR or HBL issuance, coordination with vendor to collect, validate and send documents to the consignee and the consignee''s nominated broker in destination.'
WHERE charge_code = 1027
  AND description ~* '\messity\M';
