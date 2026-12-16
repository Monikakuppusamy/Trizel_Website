-- Fix the trigger function causing "rate_card_lane_pairs does not exist" error
  -- Issue: Function has no search_path setting and unqualified table references

  CREATE OR REPLACE FUNCTION public.fix_lane_pair_ownership_after_update()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public  -- Add missing search_path
  AS $$
  BEGIN
      -- If this is an LSP-assigned rate card, fix any incorrectly owned lane pairs
      IF NEW.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != NEW.account_id THEN
          -- Fix lane pairs (qualify with public schema)
          UPDATE public.rate_card_lane_pairs
          SET account_id = NEW.vendor_account_id
          WHERE rate_card_id = NEW.id
          AND account_id = NEW.account_id;

          -- Fix charges (qualify with public schema)
          UPDATE public.rate_card_charges rcc
          SET account_id = lp.account_id
          FROM public.rate_card_lane_pairs lp
          WHERE rcc.lane_pair_id = lp.id
          AND lp.rate_card_id = NEW.id
          AND rcc.account_id != lp.account_id;
      END IF;

      RETURN NEW;
  END;
  $$;