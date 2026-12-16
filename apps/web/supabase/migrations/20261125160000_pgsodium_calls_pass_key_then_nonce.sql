-- =====================================================================================================
-- pgsodium calls pass the key, then the nonce, and convert text with convert_to / convert_from
-- =====================================================================================================
-- pgsodium's deterministic AEAD is
--   pgsodium.crypto_aead_det_encrypt(message bytea, additional bytea, key bytea, nonce bytea)
--   pgsodium.crypto_aead_det_decrypt(ciphertext bytea, additional bytea, key bytea, nonce bytea)
-- 20250712001000_add_lsp_profile_encryption.sql and 20251124204140_create_ai_token_tracking.sql passed
-- (message, additional, nonce, key) to encrypt and (ciphertext, nonce, additional, key) to decrypt.
-- The 16-byte nonce then lands where the 32-byte key belongs, and every call stops with
-- "pgsodium_crypto_aead_det_encrypt: invalid key", whatever vault.app_key holds. So:
--   - update_lsp_banking_details (LSP settings and LSP onboarding save banking details through it) and
--     encrypt_banking_details have never saved anything;
--   - lsp_profiles_decrypted could not decrypt, and turned the plaintext into JSON with bytea::text,
--     which gives the hex form ('\x7b22...'), not the text, so it could not have returned the JSON either;
--   - encrypt_ai_provider_api_key, decrypt_ai_provider_api_key and so get_ai_provider_api_key could not
--     store or read an account's key (packages/token-usage falls back to the platform key on that error).
--
-- Also fixed on the way: text <-> bytea goes through convert_to(..., 'UTF8') and convert_from(..., 'UTF8').
-- A plain text::bytea cast reads backslashes as escapes, so a value holding one was changed or refused,
-- and bytea::text returns hex. The account id is converted the same way; its bytes are unchanged, so
-- the additional data matches what the old code would have bound.
--
-- Nothing was ever encrypted by these functions, so no stored value needs re-encrypting. The stored
-- shape is unchanged: {"encrypted_data": <base64>, "nonce": <base64>}.
--
-- Signatures, SECURITY DEFINER, search_path and the grants stay as they are (CREATE OR REPLACE keeps the
-- ACL). The view keeps its 30 columns, in order, and security_invoker (20260101011854).
--
-- A SAVE MERGES INTO WHAT IS STORED (Monika's review of #711). Until this migration every save failed, so
-- no form ever had to cope with a saved value. Once saving works, the LSP settings form opens with the
-- bank fields empty (nothing in the application reads the decrypted value yet) and sends only the fields
-- typed, so a later save that changed one field would replace the whole stored object and silently drop
-- the others. update_lsp_banking_details therefore locks the profile row, decrypts what is stored (or
-- takes a legacy plain value as it is), applies only the keys sent (jsonb ||: a key sent wins, a key not
-- sent is kept, a key sent as '' is cleared), and encrypts the result. Its permission check is unchanged.
-- If the stored value cannot be decrypted, for instance after a change of vault.app_key, the save fails
-- with that error rather than overwriting what it could not read.
--
-- NO ROLLBACK FILE, on purpose. The bodies this replaces never worked: restoring them would only make
-- every banking-details save and every account AI-key call fail again, and could not read anything this
-- migration's functions stored. To back it out, revert the code and leave the functions as they are.
--
-- The key: vault.app_key, 32 bytes, written as '\x' and 64 hex characters, read with
-- current_setting('vault.app_key')::text::bytea. How it is set and checked on a project is step 13 of
-- domestic/docs/develop-provisioning-checklist.md.
-- =====================================================================================================

create or replace function public.encrypt_banking_details(
  p_data jsonb,
  p_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key   bytea := current_setting('vault.app_key')::text::bytea;
  v_nonce bytea := pgsodium.crypto_aead_det_noncegen();
begin
  return jsonb_build_object(
    'encrypted_data', encode(
      pgsodium.crypto_aead_det_encrypt(
        convert_to(p_data::text, 'UTF8'),
        convert_to(p_account_id::text, 'UTF8'),
        v_key,
        v_nonce
      ),
      'base64'
    ),
    'nonce', encode(v_nonce, 'base64')
  );
end;
$$;

comment on function public.encrypt_banking_details(jsonb, uuid) is
  'Encrypts banking details with vault.app_key (pgsodium deterministic AEAD), the account id as additional data. Returns {encrypted_data, nonce}, both base64.';

create or replace function public.update_lsp_banking_details(
  p_account_id uuid,
  p_banking_details jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stored   jsonb;
  v_existing jsonb := '{}'::jsonb;
begin
  -- Unchanged from 20260310142209: the caller must hold settings.manage on the account.
  if not public.has_permission(auth.uid(), p_account_id, 'settings.manage'::public.app_permissions) then
    raise exception 'Unauthorized: You do not have permission to update banking details';
  end if;

  -- Lock the row so two saves cannot each read the old value and the second drop the first's fields.
  select p.banking_details into v_stored
    from public.lsp_profiles p
   where p.account_id = p_account_id
     for update;

  if v_stored ? 'encrypted_data' and v_stored ? 'nonce' then
    v_existing := convert_from(
      pgsodium.crypto_aead_det_decrypt(
        decode(v_stored ->> 'encrypted_data', 'base64'),
        convert_to(p_account_id::text, 'UTF8'),
        current_setting('vault.app_key')::text::bytea,
        decode(v_stored ->> 'nonce', 'base64')
      ),
      'UTF8'
    )::jsonb;
  elsif jsonb_typeof(v_stored) = 'object' then
    -- A plain value from before encryption: keep its fields, and encrypt them with the rest.
    v_existing := v_stored;
  end if;

  update public.lsp_profiles
  set
    banking_details = public.encrypt_banking_details(
      v_existing || coalesce(p_banking_details, '{}'::jsonb),
      p_account_id
    ),
    last_modified = now(),
    updated_by = auth.uid()
  where account_id = p_account_id;
end;
$$;

comment on function public.update_lsp_banking_details(uuid, jsonb) is
  'Saves LSP banking details encrypted, merging into what is stored: a key sent replaces the stored one, a key not sent is kept, a key sent as an empty string is cleared. Requires settings.manage on the account. Fails rather than overwrites when the stored value cannot be decrypted.';

create or replace view public.lsp_profiles_decrypted
with (security_invoker = true)
as
select
  p.id,
  p.account_id,
  p.legal_name,
  p.trading_name,
  p.tax_id,
  p.date_established,
  p.website_url,
  p.company_size,
  p.freight_modes,
  p.service_types,
  p.special_capabilities,
  p.regions_covered,
  p.primary_ports,
  p.certifications,
  p.insurance_coverage,
  p.banking_details,
  p.payment_terms,
  p.preferred_currency,
  p.profile_complete,
  p.onboarding_step,
  p.onboarding_completed_at,
  p.verification_status,
  p.verified_at,
  p.verified_by,
  p.verification_notes,
  p.created_at,
  p.last_modified,
  p.created_by,
  p.updated_by,
  case
    when p.banking_details ? 'encrypted_data' and p.banking_details ? 'nonce' then
      convert_from(
        pgsodium.crypto_aead_det_decrypt(
          decode(p.banking_details ->> 'encrypted_data', 'base64'),
          convert_to(p.account_id::text, 'UTF8'),
          current_setting('vault.app_key')::text::bytea,
          decode(p.banking_details ->> 'nonce', 'base64')
        ),
        'UTF8'
      )::jsonb
    else
      null
  end as banking_details_decrypted
from public.lsp_profiles p;

comment on view public.lsp_profiles_decrypted is
  'Decrypted LSP profile data including banking details. Uses security_invoker to respect RLS policies, so it decrypts as the caller: neither authenticated nor service_role may execute pgsodium''s functions, so only postgres can read banking_details_decrypted today, and no screen reads this view.';

create or replace function public.encrypt_ai_provider_api_key(
  p_api_key text,
  p_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key   bytea := current_setting('vault.app_key')::text::bytea;
  v_nonce bytea := pgsodium.crypto_aead_det_noncegen();
begin
  return jsonb_build_object(
    'encrypted_data', encode(
      pgsodium.crypto_aead_det_encrypt(
        convert_to(p_api_key, 'UTF8'),
        convert_to(p_account_id::text, 'UTF8'),
        v_key,
        v_nonce
      ),
      'base64'
    ),
    'nonce', encode(v_nonce, 'base64')
  );
end;
$$;

comment on function public.encrypt_ai_provider_api_key(text, uuid) is
  'Encrypts an AI provider API key with vault.app_key (pgsodium deterministic AEAD), the account id as additional data. Returns {encrypted_data, nonce}, both base64.';

create or replace function public.decrypt_ai_provider_api_key(
  p_encrypted_data jsonb,
  p_account_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  return convert_from(
    pgsodium.crypto_aead_det_decrypt(
      decode(p_encrypted_data ->> 'encrypted_data', 'base64'),
      convert_to(p_account_id::text, 'UTF8'),
      current_setting('vault.app_key')::text::bytea,
      decode(p_encrypted_data ->> 'nonce', 'base64')
    ),
    'UTF8'
  );
end;
$$;

comment on function public.decrypt_ai_provider_api_key(jsonb, uuid) is
  'Decrypts an AI provider API key encrypted by encrypt_ai_provider_api_key (internal use only, never expose to client).';
