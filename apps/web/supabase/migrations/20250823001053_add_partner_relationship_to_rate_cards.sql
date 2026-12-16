-- Add partner_relationship_id column to rate_cards table
  -- This allows partners to create rate cards linked to their partnership with LSPs
  ALTER TABLE public.rate_cards
  ADD COLUMN IF NOT EXISTS partner_relationship_id uuid REFERENCES public.partner_relationships(id);

  -- Create index for performance
  CREATE INDEX IF NOT EXISTS idx_rate_cards_partner_relationship
  ON public.rate_cards(partner_relationship_id);

  -- Add comment for documentation
  COMMENT ON COLUMN public.rate_cards.partner_relationship_id IS 'Links rate card to a partner relationship for partner-created rate cards';

  -- Update RLS policy to allow partners to view their own rate cards
  CREATE POLICY "Partners can view their own rate cards" ON public.rate_cards
      FOR SELECT TO authenticated
      USING (
          EXISTS (
              SELECT 1 FROM public.partner_relationships pr
              WHERE pr.id = partner_relationship_id
              AND pr.partner_user_id = auth.uid()
          )
      );

  -- Allow partners to create/update/delete their own rate cards
  CREATE POLICY "Partners can manage their own rate cards" ON public.rate_cards
      FOR ALL TO authenticated
      USING (
          EXISTS (
              SELECT 1 FROM public.partner_relationships pr
              WHERE pr.id = partner_relationship_id
              AND pr.partner_user_id = auth.uid()
              AND pr.status = 'active'
          )
      )
      WITH CHECK (
          EXISTS (
              SELECT 1 FROM public.partner_relationships pr
              WHERE pr.id = partner_relationship_id
              AND pr.partner_user_id = auth.uid()
              AND pr.status = 'active'
          )
      );
