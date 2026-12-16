-- Add missing approval_notes column to rate_cards table
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS approval_notes text;