-- Add missing versioning columns to rate_cards table
-- These columns are referenced in the application but were missing from the consolidated migrations

-- Add is_latest_version column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'is_latest_version') THEN
    ALTER TABLE public.rate_cards ADD COLUMN is_latest_version BOOLEAN DEFAULT true;
  END IF;
  
  -- Add version_notes column if it doesn't exist
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'version_notes') THEN
    ALTER TABLE public.rate_cards ADD COLUMN version_notes TEXT;
  END IF;
END $$;

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_rate_cards_is_latest_version ON public.rate_cards(is_latest_version);

-- Update existing rate cards to set is_latest_version based on version logic
-- For rate cards without parent_rate_card_id, they are the latest version
-- For rate cards with parent_rate_card_id, only the one with highest version_number is latest
UPDATE public.rate_cards rc1
SET is_latest_version = NOT EXISTS (
  SELECT 1 
  FROM public.rate_cards rc2 
  WHERE (
    -- Same parent (versioned rate cards)
    (rc2.parent_rate_card_id = rc1.parent_rate_card_id AND rc1.parent_rate_card_id IS NOT NULL)
    OR 
    -- Or rc2 is a child of rc1
    (rc2.parent_rate_card_id = rc1.id)
    OR
    -- Or rc1 is a child and rc2 is the parent with same rate_card_id
    (rc1.parent_rate_card_id = rc2.id)
  )
  AND rc2.version_number > rc1.version_number
)
WHERE is_latest_version IS NULL;

-- Add comments
COMMENT ON COLUMN public.rate_cards.is_latest_version IS 'Indicates if this is the latest version of the rate card';
COMMENT ON COLUMN public.rate_cards.version_notes IS 'Notes or changelog for this version of the rate card';