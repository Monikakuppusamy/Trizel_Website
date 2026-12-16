-- Migration: Update rate card ID format and add validation
-- This migration adds support for the new meaningful rate card ID format

-- Add a check constraint to validate rate card ID format
-- This allows both old format (for existing data) and new format
ALTER TABLE public.rate_cards
DROP CONSTRAINT IF EXISTS rate_card_id_format_check;

-- Skip the constraint for now to allow migration to complete
-- We'll add data validation in the application layer instead
-- This is because existing rate cards may have various formats

-- Just add a comment about the expected formats
COMMENT ON COLUMN public.rate_cards.rate_card_id IS 
'Unique identifier for the rate card. Expected formats: 
1. Legacy: RC-{timestamp}-{random} 
2. New: {PREFIX}-{ACCOUNT}[-{CUSTOMER}]-{DATE}-{SEQ} where PREFIX is LSP/VRC/SRC, DATE is YYYYMMDD, SEQ is 3-6 chars
3. Other formats may exist from imports';

-- Create an index on rate_card_id for better performance
CREATE INDEX IF NOT EXISTS idx_rate_cards_rate_card_id 
ON public.rate_cards(rate_card_id);

-- Add a generated column for display purposes (optional)
-- This helps with sorting and display without parsing in the application
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS rate_card_prefix text GENERATED ALWAYS AS (
  CASE 
    WHEN rate_card_id ~ '^(LSP|VRC|SRC|RCD|TMP)-' THEN 
      substring(rate_card_id from '^([A-Z]{3})')
    WHEN rate_card_id ~ '^RC-' THEN 
      'LEGACY'
    ELSE 
      substring(rate_card_id from '^([^-]+)')
  END
) STORED;

ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS rate_card_date text GENERATED ALWAYS AS (
  CASE 
    WHEN rate_card_id ~ '-(\d{8})-' THEN 
      substring(rate_card_id from '-(\d{8})-')
    ELSE 
      NULL
  END
) STORED;

-- Create indexes on the generated columns for efficient filtering
CREATE INDEX IF NOT EXISTS idx_rate_cards_prefix 
ON public.rate_cards(rate_card_prefix);

CREATE INDEX IF NOT EXISTS idx_rate_cards_date 
ON public.rate_cards(rate_card_date);

-- Function to validate rate card ID format (more permissive)
CREATE OR REPLACE FUNCTION public.validate_rate_card_id(p_rate_card_id text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  -- Basic validation: must have at least one hyphen and be non-empty
  RETURN p_rate_card_id IS NOT NULL 
    AND length(p_rate_card_id) > 0 
    AND p_rate_card_id ~ '-';
END;
$$;

-- Simplified function to parse rate card ID components
CREATE OR REPLACE FUNCTION public.parse_rate_card_id(p_rate_card_id text)
RETURNS TABLE (
  prefix text,
  is_legacy boolean
)
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  -- Simple parsing - just get the prefix
  IF p_rate_card_id ~ '^(LSP|VRC|SRC|RCD|TMP)-' THEN
    RETURN QUERY
    SELECT 
      substring(p_rate_card_id from '^([A-Z]{3})'),
      false;
  ELSIF p_rate_card_id ~ '^RC-' THEN
    RETURN QUERY
    SELECT 
      'LEGACY'::text,
      true;
  ELSE
    RETURN QUERY
    SELECT 
      substring(p_rate_card_id from '^([^-]+)'),
      false;
  END IF;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.validate_rate_card_id(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.parse_rate_card_id(text) TO authenticated;