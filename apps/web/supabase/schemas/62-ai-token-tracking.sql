/*
 * -------------------------------------------------------
 * Section: AI Token Usage Tracking
 * Track AI provider token consumption per account/client for invoice extraction
 * Provider-agnostic design to support Gemini, Claude, OpenAI, and future providers
 * -------------------------------------------------------
 */

-- =====================================================
-- ENUMS
-- =====================================================

-- AI Provider enum - extensible for future providers
CREATE TYPE public.ai_provider AS ENUM (
  'gemini',
  'claude',
  'openai'
);

COMMENT ON TYPE public.ai_provider IS 'AI provider types for token usage tracking';

-- Add token metrics to existing usage_metric_type enum
-- Note: This will be done via ALTER TYPE in migration to avoid recreating the enum
-- ALTER TYPE usage_metric_type ADD VALUE 'ai_input_tokens';
-- ALTER TYPE usage_metric_type ADD VALUE 'ai_output_tokens';
-- ALTER TYPE usage_metric_type ADD VALUE 'ai_total_tokens';

-- =====================================================
-- TABLES
-- =====================================================

-- AI Token Usage table - detailed per-invoice tracking
CREATE TABLE IF NOT EXISTS public.ai_token_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  provider public.ai_provider NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  model_name TEXT NOT NULL, -- e.g., "gemini-2.5-flash", "claude-3-opus", "gpt-4"
  processing_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'success', -- 'success', 'partial', 'failed'
  source TEXT NOT NULL, -- 'direct_upload', 'email'
  uses_custom_api_key BOOLEAN NOT NULL DEFAULT false, -- true if account-specific key was used
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  
  -- Ensure we don't duplicate token usage for the same invoice
  UNIQUE(invoice_id, provider)
);

COMMENT ON TABLE public.ai_token_usage IS 'Detailed per-invoice AI token usage tracking';
COMMENT ON COLUMN public.ai_token_usage.provider IS 'AI provider used (gemini, claude, openai)';
COMMENT ON COLUMN public.ai_token_usage.uses_custom_api_key IS 'Whether account-specific API key was used vs platform key';

-- Indexes for efficient queries
CREATE INDEX idx_ai_token_usage_account_id ON public.ai_token_usage(account_id);
CREATE INDEX idx_ai_token_usage_invoice_id ON public.ai_token_usage(invoice_id);
CREATE INDEX idx_ai_token_usage_provider ON public.ai_token_usage(provider);
CREATE INDEX idx_ai_token_usage_processing_timestamp ON public.ai_token_usage(processing_timestamp);
CREATE INDEX idx_ai_token_usage_account_period ON public.ai_token_usage(account_id, processing_timestamp);

-- AI Provider API Keys table - encrypted storage for per-account API keys
CREATE TABLE IF NOT EXISTS public.ai_provider_api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  provider public.ai_provider NOT NULL,
  encrypted_api_key JSONB NOT NULL, -- Encrypted using pgsodium
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Ensure one active key per account-provider combination
  UNIQUE(account_id, provider)
);

COMMENT ON TABLE public.ai_provider_api_keys IS 'Encrypted API keys for AI providers per account (super admin only)';
COMMENT ON COLUMN public.ai_provider_api_keys.encrypted_api_key IS 'Encrypted API key using pgsodium with account_id as additional data';
COMMENT ON COLUMN public.ai_provider_api_keys.created_by IS 'User who created/updated the key (should be super admin)';

-- Indexes
CREATE INDEX idx_ai_provider_api_keys_account_id ON public.ai_provider_api_keys(account_id);
CREATE INDEX idx_ai_provider_api_keys_provider ON public.ai_provider_api_keys(provider);
CREATE INDEX idx_ai_provider_api_keys_active ON public.ai_provider_api_keys(account_id, provider, is_active) WHERE is_active = true;

-- =====================================================
-- ENCRYPTION FUNCTIONS FOR API KEYS
-- =====================================================

-- Enable pgsodium extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pgsodium;

-- Function to encrypt API key
CREATE OR REPLACE FUNCTION public.encrypt_ai_provider_api_key(
  p_api_key TEXT,
  p_account_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key bytea;
  v_nonce bytea;
  v_encrypted bytea;
BEGIN
  -- Get the application key from vault
  v_key := (SELECT current_setting('vault.app_key')::text)::bytea;
  
  -- Generate a random nonce
  v_nonce := pgsodium.crypto_aead_det_noncegen();
  
  -- Encrypt the API key
  -- pgsodium takes (message, additional, key, nonce); text goes through convert_to
  -- (20261125160000_pgsodium_calls_pass_key_then_nonce.sql)
  v_encrypted := pgsodium.crypto_aead_det_encrypt(
    convert_to(p_api_key, 'UTF8'),
    convert_to(p_account_id::text, 'UTF8'), -- Additional data (account_id)
    v_key,
    v_nonce
  );
  
  -- Return the encrypted data with nonce
  RETURN jsonb_build_object(
    'encrypted_data', encode(v_encrypted, 'base64'),
    'nonce', encode(v_nonce, 'base64')
  );
END;
$$;

COMMENT ON FUNCTION public.encrypt_ai_provider_api_key IS 'Encrypts AI provider API key using Supabase Vault with account-specific additional data';

-- Function to decrypt API key (for internal use only)
CREATE OR REPLACE FUNCTION public.decrypt_ai_provider_api_key(
  p_encrypted_data JSONB,
  p_account_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key bytea;
  v_decrypted bytea;
BEGIN
  -- Get the application key from vault
  v_key := (SELECT current_setting('vault.app_key')::text)::bytea;
  
  -- Decrypt the API key
  -- pgsodium takes (ciphertext, additional, key, nonce)
  -- (20261125160000_pgsodium_calls_pass_key_then_nonce.sql)
  v_decrypted := pgsodium.crypto_aead_det_decrypt(
    decode(p_encrypted_data->>'encrypted_data', 'base64'),
    convert_to(p_account_id::text, 'UTF8'), -- Additional data (account_id)
    v_key,
    decode(p_encrypted_data->>'nonce', 'base64')
  );
  
  -- Return as text
  RETURN convert_from(v_decrypted, 'UTF8');
END;
$$;

COMMENT ON FUNCTION public.decrypt_ai_provider_api_key IS 'Decrypts AI provider API key (internal use only, never expose to client)';

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.encrypt_ai_provider_api_key(TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decrypt_ai_provider_api_key(JSONB, UUID) TO service_role; -- Only service role can decrypt

-- =====================================================
-- ROW LEVEL SECURITY (RLS)
-- =====================================================

-- Enable RLS on tables
ALTER TABLE public.ai_token_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_api_keys ENABLE ROW LEVEL SECURITY;

-- RLS Policies for ai_token_usage

-- Account owners/admins can view their account's token usage
CREATE POLICY "ai_token_usage_read" ON public.ai_token_usage
  FOR SELECT TO authenticated
  USING (
    public.has_role_on_account(account_id)
    OR public.is_super_admin()
  );

-- System/service role can insert/update token usage
CREATE POLICY "ai_token_usage_system" ON public.ai_token_usage
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- RLS Policies for ai_provider_api_keys

-- Account owners/admins can view their account's keys (masked - only see that key exists, not the value)
CREATE POLICY "ai_provider_api_keys_read" ON public.ai_provider_api_keys
  FOR SELECT TO authenticated
  USING (
    public.has_role_on_account(account_id)
    OR public.is_super_admin()
  );

-- Only super admins can insert/update/delete API keys
CREATE POLICY "ai_provider_api_keys_manage" ON public.ai_provider_api_keys
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- System/service role can manage keys (for Edge Functions)
CREATE POLICY "ai_provider_api_keys_system" ON public.ai_provider_api_keys
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- =====================================================
-- AGGREGATION FUNCTIONS
-- =====================================================

-- Function to aggregate token usage into usage_tracking table
CREATE OR REPLACE FUNCTION public.aggregate_ai_token_usage(
  p_account_id UUID,
  p_period_start DATE,
  p_period_end DATE,
  p_provider public.ai_provider DEFAULT NULL -- NULL means aggregate all providers
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_input_tokens DECIMAL(10, 2);
  v_output_tokens DECIMAL(10, 2);
  v_total_tokens DECIMAL(10, 2);
BEGIN
  -- Aggregate input tokens
  SELECT COALESCE(SUM(input_tokens), 0) INTO v_input_tokens
  FROM public.ai_token_usage
  WHERE account_id = p_account_id
    AND processing_timestamp >= p_period_start::timestamptz
    AND processing_timestamp < (p_period_end + interval '1 day')::timestamptz
    AND (p_provider IS NULL OR provider = p_provider);
  
  -- Aggregate output tokens
  SELECT COALESCE(SUM(output_tokens), 0) INTO v_output_tokens
  FROM public.ai_token_usage
  WHERE account_id = p_account_id
    AND processing_timestamp >= p_period_start::timestamptz
    AND processing_timestamp < (p_period_end + interval '1 day')::timestamptz
    AND (p_provider IS NULL OR provider = p_provider);
  
  -- Aggregate total tokens
  SELECT COALESCE(SUM(total_tokens), 0) INTO v_total_tokens
  FROM public.ai_token_usage
  WHERE account_id = p_account_id
    AND processing_timestamp >= p_period_start::timestamptz
    AND processing_timestamp < (p_period_end + interval '1 day')::timestamptz
    AND (p_provider IS NULL OR provider = p_provider);
  
  -- Insert or update usage_tracking for input tokens
  IF v_input_tokens > 0 THEN
    INSERT INTO public.usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      p_account_id,
      'ai_input_tokens'::usage_metric_type,
      v_input_tokens,
      'tokens',
      p_period_start,
      p_period_end
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end)
    DO UPDATE SET
      quantity = EXCLUDED.quantity,
      updated_at = NOW();
  END IF;
  
  -- Insert or update usage_tracking for output tokens
  IF v_output_tokens > 0 THEN
    INSERT INTO public.usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      p_account_id,
      'ai_output_tokens'::usage_metric_type,
      v_output_tokens,
      'tokens',
      p_period_start,
      p_period_end
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end)
    DO UPDATE SET
      quantity = EXCLUDED.quantity,
      updated_at = NOW();
  END IF;
  
  -- Insert or update usage_tracking for total tokens
  IF v_total_tokens > 0 THEN
    INSERT INTO public.usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      p_account_id,
      'ai_total_tokens'::usage_metric_type,
      v_total_tokens,
      'tokens',
      p_period_start,
      p_period_end
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end)
    DO UPDATE SET
      quantity = EXCLUDED.quantity,
      updated_at = NOW();
  END IF;
END;
$$;

COMMENT ON FUNCTION public.aggregate_ai_token_usage IS 'Aggregates AI token usage from ai_token_usage table into usage_tracking for billing periods';

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.aggregate_ai_token_usage(UUID, DATE, DATE, public.ai_provider) TO service_role;

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Function to get API key for an account (returns decrypted key for service role only)
CREATE OR REPLACE FUNCTION public.get_ai_provider_api_key(
  p_account_id UUID,
  p_provider public.ai_provider
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_encrypted_key JSONB;
  v_api_key TEXT;
BEGIN
  -- Get encrypted key from database
  SELECT encrypted_api_key INTO v_encrypted_key
  FROM public.ai_provider_api_keys
  WHERE account_id = p_account_id
    AND provider = p_provider
    AND is_active = true
  LIMIT 1;
  
  -- If no account-specific key found, return NULL (caller should use platform key)
  IF v_encrypted_key IS NULL THEN
    RETURN NULL;
  END IF;
  
  -- Decrypt and return
  v_api_key := public.decrypt_ai_provider_api_key(v_encrypted_key, p_account_id);
  RETURN v_api_key;
END;
$$;

COMMENT ON FUNCTION public.get_ai_provider_api_key IS 'Gets decrypted API key for an account (service role only, for Edge Functions)';

-- Grant execute permissions (service role only - never expose to authenticated users)
GRANT EXECUTE ON FUNCTION public.get_ai_provider_api_key(UUID, public.ai_provider) TO service_role;

