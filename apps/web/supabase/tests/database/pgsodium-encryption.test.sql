BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(21);

-- ============================================================
-- 20261125160000_pgsodium_calls_pass_key_then_nonce.sql
--
-- pgsodium.crypto_aead_det_encrypt / _decrypt take (text, additional, key, nonce). The functions
-- from 20250712001000 and 20251124204140 passed the nonce where the key belongs, so every call
-- stopped with "invalid key" whatever vault.app_key held: LSP banking details and account AI keys
-- were never saved. These assertions run the real functions end to end with a real key, so they
-- fail if the order, the text conversion or the additional data is wrong again.
--
-- vault.app_key is set for this transaction only (set_config(..., true)), from pgsodium's own
-- key generator, so no key is written anywhere.
-- ============================================================

select set_config('vault.app_key', '\x' || encode(pgsodium.crypto_aead_det_keygen(), 'hex'), true) is not null as key_set;

select tests.create_supabase_user('pgs_owner',  'pgs_owner@test.com');
select tests.create_supabase_user('pgs_viewer', 'pgs_viewer@test.com');
select tests.create_supabase_user('pgs_other',  'pgs_other@test.com');

set local role postgres;

select public.create_team_account('PgsLsp'::text,   tests.get_supabase_uid('pgs_owner'));
select public.create_team_account('PgsOther'::text, tests.get_supabase_uid('pgs_other'));

insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('pgs_viewer'), makerkit.get_account_id_by_slug('pgslsp'), 'invoice_viewer');

insert into public.lsp_profiles (account_id, legal_name, tax_id)
values (makerkit.get_account_id_by_slug('pgslsp'),   'Pgs LSP',   'PGS-TAX-1'),
       (makerkit.get_account_id_by_slug('pgsother'), 'Pgs Other', 'PGS-TAX-2');

create temporary table pgs_ids as
select makerkit.get_account_id_by_slug('pgslsp') as lsp, makerkit.get_account_id_by_slug('pgsother') as other;
grant select on pgs_ids to authenticated;

-- ============================================================
-- PART 1: banking details, through the function the app calls
-- ============================================================

-- A backslash and a non-ASCII character: a text::bytea cast reads the first as an escape, and
-- bytea::text returns hex, so both catch the old conversions.
create temporary table pgs_input as
select '{"bank_name": "Bänk \\ Co-op", "account_name": "Pgs LSP", "account_number": "004455667788", "iban": "GB00PGS0001"}'::jsonb as banking;
grant select on pgs_input to authenticated;

select tests.authenticate_as('pgs_owner');

select lives_ok(
  $$ select public.update_lsp_banking_details((select lsp from pgs_ids), (select banking from pgs_input)) $$,
  'PGS-01: the owner (settings.manage) saves banking details through update_lsp_banking_details'
);

set local role postgres;

select is(
  (select array(select jsonb_object_keys(banking_details) order by 1)
     from public.lsp_profiles where account_id = (select lsp from pgs_ids)),
  array['encrypted_data', 'nonce'],
  'PGS-02: the stored value is {encrypted_data, nonce} and nothing else'
);

select ok(
  (select position('004455667788' in banking_details::text) = 0
      and position('Bänk' in banking_details::text) = 0
     from public.lsp_profiles where account_id = (select lsp from pgs_ids)),
  'PGS-03: the stored value does not contain the account number or the bank name in clear'
);

select is(
  (select banking_details_decrypted from public.lsp_profiles_decrypted
    where account_id = (select lsp from pgs_ids)),
  (select banking from pgs_input),
  'PGS-04: lsp_profiles_decrypted returns exactly what was saved, backslash and non-ASCII included'
);

-- A save merges into what is stored (Monika's review of #711): the settings form opens with the bank
-- fields empty and sends only what was typed, so a save of one field must not drop the others.
select tests.authenticate_as('pgs_owner');

select lives_ok(
  $$ select public.update_lsp_banking_details((select lsp from pgs_ids), '{"iban": "GB00PGS0002"}'::jsonb) $$,
  'PGS-17: the owner saves one field on its own'
);

set local role postgres;

select is(
  (select banking_details_decrypted from public.lsp_profiles_decrypted where account_id = (select lsp from pgs_ids)),
  (select banking || '{"iban": "GB00PGS0002"}'::jsonb from pgs_input),
  'PGS-18: that field is replaced and every other stored field is kept'
);

select tests.authenticate_as('pgs_owner');
select public.update_lsp_banking_details((select lsp from pgs_ids), '{"account_name": ""}'::jsonb);
set local role postgres;

select is(
  (select banking_details_decrypted from public.lsp_profiles_decrypted where account_id = (select lsp from pgs_ids)),
  (select banking || '{"iban": "GB00PGS0002", "account_name": ""}'::jsonb from pgs_input),
  'PGS-19: a field sent empty is cleared, and the rest are still kept'
);

select is(
  (select banking_details_decrypted from public.lsp_profiles_decrypted
    where account_id = (select other from pgs_ids)),
  null,
  'PGS-06: a profile with no encrypted banking details reads as null, not an error'
);

-- The account id is the additional data: a ciphertext moved to another account does not decrypt.
update public.lsp_profiles
   set banking_details = (select banking_details from public.lsp_profiles
                           where account_id = (select lsp from pgs_ids))
 where account_id = (select other from pgs_ids);

select throws_ok(
  $$ select banking_details_decrypted from public.lsp_profiles_decrypted
      where account_id = (select other from pgs_ids) $$,
  'pgsodium_crypto_aead_det_decrypt: invalid ciphertext',
  'PGS-05: banking details copied to another account do not decrypt there (the account id is bound in)'
);

-- A stored value that cannot be decrypted is not overwritten: the save fails instead.
select tests.authenticate_as('pgs_other');

select throws_ok(
  $$ select public.update_lsp_banking_details((select other from pgs_ids), '{"iban": "XX00"}'::jsonb) $$,
  'pgsodium_crypto_aead_det_decrypt: invalid ciphertext',
  'PGS-20: a save over a value it cannot decrypt fails rather than replacing it'
);

set local role postgres;

-- A plain value from before encryption is kept, and encrypted along with the new field.
update public.lsp_profiles set banking_details = '{"bank_name": "Plain Bank"}'::jsonb
 where account_id = (select other from pgs_ids);

select tests.authenticate_as('pgs_other');
select public.update_lsp_banking_details((select other from pgs_ids), '{"iban": "GB00PLAIN"}'::jsonb);
set local role postgres;

select is(
  (select banking_details_decrypted from public.lsp_profiles_decrypted where account_id = (select other from pgs_ids)),
  '{"bank_name": "Plain Bank", "iban": "GB00PLAIN"}'::jsonb,
  'PGS-21: a plain value from before encryption is kept and encrypted with the new field'
);

select tests.authenticate_as('pgs_viewer');

select throws_ok(
  $$ select public.update_lsp_banking_details((select lsp from pgs_ids), '{"bank_name": "x"}'::jsonb) $$,
  'Unauthorized: You do not have permission to update banking details',
  'PGS-07: an invoice_viewer, which has no settings.manage, is still refused'
);

set local role postgres;

-- ============================================================
-- PART 2: account AI provider keys
-- ============================================================

select is(
  public.decrypt_ai_provider_api_key(
    public.encrypt_ai_provider_api_key('sk-pgs\test-ключ', (select lsp from pgs_ids)),
    (select lsp from pgs_ids)),
  'sk-pgs\test-ключ',
  'PGS-08: an AI provider key round-trips through encrypt and decrypt, backslash and non-ASCII included'
);

select throws_ok(
  $$ select public.decrypt_ai_provider_api_key(
       public.encrypt_ai_provider_api_key('sk-pgs-test', (select lsp from pgs_ids)),
       (select other from pgs_ids)) $$,
  'pgsodium_crypto_aead_det_decrypt: invalid ciphertext',
  'PGS-09: a key encrypted for one account does not decrypt for another'
);

select throws_ok(
  $$ select public.decrypt_ai_provider_api_key(
       jsonb_set(e, '{encrypted_data}', to_jsonb(encode(decode(e ->> 'encrypted_data', 'base64') || '\x00'::bytea, 'base64'))),
       (select lsp from pgs_ids))
       from (select public.encrypt_ai_provider_api_key('sk-pgs-test', (select lsp from pgs_ids)) as e) s $$,
  'pgsodium_crypto_aead_det_decrypt: invalid ciphertext',
  'PGS-10: a changed ciphertext does not decrypt'
);

select isnt(
  public.encrypt_ai_provider_api_key('sk-pgs-test', (select lsp from pgs_ids)) ->> 'nonce',
  public.encrypt_ai_provider_api_key('sk-pgs-test', (select lsp from pgs_ids)) ->> 'nonce',
  'PGS-11: each encryption draws a fresh nonce'
);

-- An empty key is refused, not used.
select set_config('vault.app_key', '', true);

select throws_ok(
  $$ select public.encrypt_ai_provider_api_key('sk-pgs-test', (select lsp from pgs_ids)) $$,
  'pgsodium_crypto_aead_det_encrypt: invalid key',
  'PGS-12: with an empty vault.app_key nothing is encrypted'
);

-- ============================================================
-- PART 3: what the migration must not change
-- ============================================================

select is(
  (select reloptions from pg_class where oid = 'public.lsp_profiles_decrypted'::regclass),
  array['security_invoker=true'],
  'PGS-13: lsp_profiles_decrypted keeps security_invoker'
);

select is(
  (select count(*)::int from pg_attribute
    where attrelid = 'public.lsp_profiles_decrypted'::regclass and attnum > 0 and not attisdropped),
  30,
  'PGS-14: lsp_profiles_decrypted keeps its 30 columns'
);

select ok(
  not has_function_privilege('authenticated', 'public.encrypt_banking_details(jsonb, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.decrypt_ai_provider_api_key(jsonb, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.update_lsp_banking_details(uuid, jsonb)', 'execute'),
  'PGS-15: authenticated still cannot call encrypt_banking_details or decrypt_ai_provider_api_key, nor anon update_lsp_banking_details'
);

select ok(
  has_function_privilege('authenticated', 'public.update_lsp_banking_details(uuid, jsonb)', 'execute'),
  'PGS-16: authenticated can still call update_lsp_banking_details, the function the app uses'
);

select * from finish();

ROLLBACK;
