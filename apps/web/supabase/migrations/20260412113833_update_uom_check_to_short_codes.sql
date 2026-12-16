-- Replace long-form UOM check constraint with short codes from
-- the units_of_measurement table. All write paths (CSV upload,
-- edit form, charge templates) now store canonical short codes.
--
-- Also migrates any existing rows from long-form to short codes.

-- Step 1: Drop old constraint (must come before UPDATE so short codes are allowed)
ALTER TABLE rate_card_charges DROP CONSTRAINT IF EXISTS rate_card_charges_uom_check;

-- Step 2: Migrate existing data from long-form to short codes
UPDATE rate_card_charges SET uom = CASE uom
  WHEN 'per container' THEN 'CNTR'
  WHEN 'per shipment' THEN 'SHPT'
  WHEN 'per cbm' THEN 'CBM'
  WHEN 'per kg' THEN 'KG'
  WHEN 'per ton' THEN 'MT'
  WHEN 'per document' THEN 'DOC'
  WHEN 'per hour' THEN 'HOUR'
  WHEN 'per day' THEN 'DAY'
  WHEN 'per unit' THEN 'UNIT'
  WHEN 'percentage' THEN 'PCT'
  WHEN 'fixed' THEN 'LS'
  ELSE uom
END
WHERE uom IN (
  'per container', 'per shipment', 'per cbm', 'per kg', 'per ton',
  'per document', 'per hour', 'per day', 'per unit', 'percentage', 'fixed'
);

-- Step 3: Add new constraint with short codes matching units_of_measurement
ALTER TABLE rate_card_charges ADD CONSTRAINT rate_card_charges_uom_check
  CHECK (
    uom IN (
      -- Container
      'CNTR', 'FEU', 'TEU',
      -- Shipment
      'SHPT', 'BL', 'CNSGN',
      -- Volume
      'CBM', 'CFT', 'LTR',
      -- Weight
      'KG', 'LBS', 'LT', 'MT', 'TON',
      -- Piece
      'DOC', 'EA', 'LS', 'PCS', 'SET', 'UNIT',
      -- Time
      'DAY', 'HOUR', 'WEEK',
      -- Percentage
      'PCT'
    )
    OR uom IS NULL
  );
