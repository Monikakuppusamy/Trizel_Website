-- Initialize tracking for the new LSP-specific metrics
-- This migration must run AFTER the enum values have been added and committed

DO $$
DECLARE
  v_account RECORD;
  v_period_start DATE;
  v_period_end DATE;
BEGIN
  v_period_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_period_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Initialize lane_pairs tracking for LSP accounts
  FOR v_account IN 
    SELECT id FROM public.accounts WHERE account_type = 'lsp'
  LOOP
    -- Check if tracking already exists for lane_pairs
    IF NOT EXISTS (
      SELECT 1 FROM public.usage_tracking
      WHERE account_id = v_account.id
        AND metric_type = 'lane_pairs'
        AND period_start = v_period_start
    ) THEN
      INSERT INTO public.usage_tracking (
        account_id,
        metric_type,
        quantity,
        unit,
        period_start,
        period_end,
        metadata
      ) VALUES (
        v_account.id,
        'lane_pairs',
        public.get_unique_routes_count(v_account.id),
        'count',
        v_period_start,
        v_period_end,
        jsonb_build_object(
          'initialized', true,
          'description', 'Unique route combinations from approved rate cards'
        )
      );
      
      RAISE NOTICE 'Initialized lane_pairs tracking for LSP account %', v_account.id;
    END IF;
    
    -- Check if tracking already exists for customer_accounts
    IF NOT EXISTS (
      SELECT 1 FROM public.usage_tracking
      WHERE account_id = v_account.id
        AND metric_type = 'customer_accounts'
        AND period_start = v_period_start
    ) THEN
      INSERT INTO public.usage_tracking (
        account_id,
        metric_type,
        quantity,
        unit,
        period_start,
        period_end,
        metadata
      ) VALUES (
        v_account.id,
        'customer_accounts',
        public.get_customer_accounts_count(v_account.id),
        'count',
        v_period_start,
        v_period_end,
        jsonb_build_object(
          'initialized', true,
          'description', 'Distinct customer accounts with active rate cards'
        )
      );
      
      RAISE NOTICE 'Initialized customer_accounts tracking for LSP account %', v_account.id;
    END IF;
  END LOOP;
  
  RAISE NOTICE 'LSP metrics initialization complete';
END;
$$;