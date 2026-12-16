-- Fix foreign key constraints to allow deletion of rate cards
-- Drop existing constraint
ALTER TABLE public.line_item_validations 
DROP CONSTRAINT IF EXISTS line_item_validations_matched_charge_id_fkey;

-- Add it back with ON DELETE SET NULL
ALTER TABLE public.line_item_validations
ADD CONSTRAINT line_item_validations_matched_charge_id_fkey 
FOREIGN KEY (matched_charge_id) 
REFERENCES public.rate_card_charges(id) 
ON DELETE SET NULL;

-- Do the same for rate card and lane pair references
ALTER TABLE public.line_item_validations 
DROP CONSTRAINT IF EXISTS line_item_validations_matched_rate_card_id_fkey;

ALTER TABLE public.line_item_validations
ADD CONSTRAINT line_item_validations_matched_rate_card_id_fkey 
FOREIGN KEY (matched_rate_card_id) 
REFERENCES public.rate_cards(id) 
ON DELETE SET NULL;

ALTER TABLE public.line_item_validations 
DROP CONSTRAINT IF EXISTS line_item_validations_matched_lane_pair_id_fkey;

ALTER TABLE public.line_item_validations
ADD CONSTRAINT line_item_validations_matched_lane_pair_id_fkey 
FOREIGN KEY (matched_lane_pair_id) 
REFERENCES public.rate_card_lane_pairs(id) 
ON DELETE SET NULL;