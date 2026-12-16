-- Replace the hardcoded UOM check constraint with a foreign key to
-- units_of_measurement.uom_code. Adding a new UOM row to the table
-- automatically makes it a valid value — no migration needed.

-- Step 1: Ensure all required UOM codes exist in units_of_measurement.
-- The original seed (20250624120000) had 23 codes but missed DOC and LS.
-- The shipment seed (20251201005453) added BL, SHPT, CNSGN.
-- Insert any missing codes so the FK constraint won't fail on existing data.
INSERT INTO public.units_of_measurement (uom_code, uom_name, description, uom_type, conversion_factor)
VALUES
    ('DOC', 'Per Document', 'Charge applied per document', 'PIECE', 1.0),
    ('LS', 'Lump Sum', 'Fixed lump sum charge', 'PIECE', 1.0)
ON CONFLICT (uom_code) DO NOTHING;

-- Step 2: Drop old check constraint
ALTER TABLE rate_card_charges
  DROP CONSTRAINT IF EXISTS rate_card_charges_uom_check;

-- Step 3: Add FK to units_of_measurement
ALTER TABLE rate_card_charges
  ADD CONSTRAINT rate_card_charges_uom_fk
  FOREIGN KEY (uom) REFERENCES units_of_measurement(uom_code);
