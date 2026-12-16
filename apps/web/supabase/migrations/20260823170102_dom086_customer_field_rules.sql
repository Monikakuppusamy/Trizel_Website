-- 086 · AT-COM-003 (TRZ-CUS, wave 8) · every refusal the customer form can produce, as a sentence
-- an operations person can act on, bound to the field that caused it.
--
-- Lane range 085-088. Rule 9: references only `public.customer_tax_identities` (dom070),
-- `public.customer_relationships` (platform) and `public.trz_has_any` (dom061).
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE PROBLEM. dom070 made a customer's GST identity real by putting eleven constraints under it,
-- and it was right to. What it could not do is answer the person typing. Provoke each one and this
-- is what Postgres says, verbatim:
--
--     new row for relation "customer_tax_identities" violates check constraint
--     "customer_tax_identities_gstin_embeds_pan_chk"
--
-- That is a true statement and a useless one. It does not say which box on the screen is wrong, it
-- does not say what the value should look like, and the operator's next move is to guess. A form
-- that hands an operations person a raw constraint violation has not finished the job dom070
-- started: the value is refused, but the customer still cannot be entered.
--
-- THE FIX IS NOT A SECOND COPY OF THE RULES. The tempting shape — re-implement the GSTIN grammar
-- in TypeScript so the form can check it before submitting — creates two authorities on what a
-- GSTIN is, and the day they disagree nobody can say which one is the system. This build has paid
-- for that shape twice (the persona/role split TRZ-PLT closed; the JSONB/column split dom070
-- closed). So the constraint stays the ONLY authority on whether a value is acceptable, and what
-- is stored here is the TRANSLATION of its refusal: constraint name -> field, sentence, example.
-- Nothing here can accept a value the database refuses, or refuse one it accepts, because nothing
-- here evaluates a value at all.
--
-- EXHAUSTIVENESS IS THE PROPERTY, NOT COVERAGE. A translation table with most of the constraints in
-- it is worse than none, because the missing one surfaces as a raw 23514 from a screen that
-- otherwise looks finished. migrations/tests/cus_customer_master.test.sql asserts that EVERY check
-- and unique constraint on `customer_tax_identities` and `customer_relationships` has a row here,
-- derived from pg_constraint rather than from a list someone typed — so a constraint added by a
-- later wave fails that test until it is given a sentence. Same standard as TRZ-COM's AT-COM-014
-- census and TRZ-PLT's write-path registry.

create table if not exists public.trz_customer_field_rules (
  constraint_name text primary key,
  -- The relation the constraint lives on, so a caller can tell a customer-master refusal from a
  -- tax-identity one without parsing the name.
  relation        text not null check (relation in ('customer_relationships','customer_tax_identities')),
  -- The FORM FIELD to attach the message to. This is the whole point: 'gstin' puts the sentence
  -- under the GSTIN box rather than in a banner at the top of the page. '*' means the refusal is
  -- about the record as a whole and has no single offending box.
  field           text not null,
  -- What an operations person should read. Written to be actionable: what is wrong, and what right
  -- looks like. No constraint names, no SQLSTATEs, no "invalid input".
  message         text not null check (length(btrim(message)) > 0),
  -- A well-formed value of the kind being asked for. Shown beside the box, not substituted into it:
  -- an example a form can paste is an invented identifier on a tax document waiting to happen.
  example         text,
  created_at      timestamptz not null default now()
);
comment on table public.trz_customer_field_rules is
  'AT-COM-003 · the translation from a Postgres constraint refusal to a sentence bound to a form field. The constraint remains the only authority on whether a value is acceptable; this says what to tell the person. Asserted exhaustive against pg_constraint in migrations/tests/cus_customer_master.test.sql.';
comment on column public.trz_customer_field_rules.field is
  'The form field the message belongs under. ''*'' when the refusal is about the record rather than one box.';

alter table public.trz_customer_field_rules enable row level security;
-- Reference data about the SHAPE of a record, identical for every tenant and carrying no tenant
-- row: readable by any signed-in session, exactly like public.trz_write_paths (dom063). There is no
-- write policy, so no session writes it; it changes when a migration changes a constraint.
drop policy if exists "trz_customer_field_rules_select_policy" on public.trz_customer_field_rules;
create policy "trz_customer_field_rules_select_policy" on public.trz_customer_field_rules
  for select to authenticated using (true);
grant select on table public.trz_customer_field_rules to authenticated, service_role;

insert into public.trz_customer_field_rules (constraint_name, relation, field, message, example) values

-- ── the GST identity · dom070's eleven ───────────────────────────────────────────────────────
('customer_tax_identities_gstin_chk', 'customer_tax_identities', 'gstin',
 'That is not a GSTIN. A GSTIN is exactly fifteen characters: two digits for the state, then the ten-character PAN, then the entity number (1-9 or A-Z), then the letter Z, then one check character. Letters are upper case.',
 '33AAACP1234P1ZL'),

('customer_tax_identities_pan_chk', 'customer_tax_identities', 'pan',
 'That is not a PAN. A PAN is exactly ten characters: five letters, four digits, one letter, all upper case.',
 'AAACP1234P'),

-- The one no format check catches, and the one that produces an invoice the GST portal rejects.
('customer_tax_identities_gstin_embeds_pan_chk', 'customer_tax_identities', 'pan',
 'The PAN and the GSTIN disagree. Characters 3 to 12 of a GSTIN ARE the PAN of the registered person, so the two have to be the same ten characters. Check which of them was mistyped before saving either.',
 'GSTIN 33AAACP1234P1ZL carries PAN AAACP1234P'),

-- IGST Act s.12(8)(a): for a registered recipient the place of supply IS its registered state, so
-- this disagreement decides CGST/SGST against IGST and is a tax error, not a typo.
('customer_tax_identities_gstin_state_chk', 'customer_tax_identities', 'state_of_supply',
 'The state of supply does not match the GSTIN. The first two digits of a GSTIN are the state the customer is registered in, and for a registered customer that state is the place of supply. Either pick the state the GSTIN names, or correct the GSTIN.',
 'a GSTIN beginning 33 belongs to Tamil Nadu'),

('customer_tax_identities_state_known_chk', 'customer_tax_identities', 'state_of_supply',
 'That state has no GST state code, so an invoice to this customer could not carry a place of supply. Choose a state from the list.',
 'Tamil Nadu'),

('customer_tax_identities_pin_chk', 'customer_tax_identities', 'billing_pin',
 'That is not an Indian PIN code. Six digits, and the first one is never 0.',
 '600002'),

('customer_tax_identities_address_chk', 'customer_tax_identities', 'billing_address',
 'A billing address is required. A tax invoice has to say where it is billed to, and this is the only place that answer is kept.',
 '12 Anna Salai, Chennai'),

('customer_tax_identities_registration_type_chk', 'customer_tax_identities', 'registration_type',
 'That is not a registration type. Choose one of: regular, composition, unregistered, sez, overseas.',
 'regular'),

('customer_tax_identities_invoice_format_chk', 'customer_tax_identities', 'invoice_format',
 'Billing is either one invoice per shipment (individual) or one per period (consolidated).',
 'individual'),

-- The contradiction that used to be storable: 'regular' IS a registration, and a registration
-- without its number is not one.
('customer_tax_identities_registered_has_gstin_chk', 'customer_tax_identities', 'gstin',
 'A customer registered under GST has to have a GSTIN - that number IS the registration. If this customer is not registered, set the registration type to unregistered instead of leaving the GSTIN blank.',
 '33AAACP1234P1ZL, or registration type "unregistered"'),

('customer_tax_identities_one_per_customer', 'customer_tax_identities', '*',
 'This customer already has a tax identity on file. Edit the existing one rather than adding a second: an invoice reads exactly one recipient block.',
 null),

('customer_tax_identities_account_gstin_idx', 'customer_tax_identities', 'gstin',
 'Another customer on this account already carries that GSTIN. One registration belongs to one customer; if this is the same legal entity trading under a second name, put it on the existing customer.',
 null),

-- ── the customer master ──────────────────────────────────────────────────────────────────────
('customer_relationships_customer_status_check', 'customer_relationships', 'customer_status',
 'A customer is active, inactive, pending or suspended.',
 'active'),

('customer_relationships_lsp_account_id_customer_code_key', 'customer_relationships', 'customer_code',
 'That customer code is already in use on this account. Codes appear on documents and in the reports, so two customers cannot share one.',
 'DEMO-C8'),

-- The trap that cost the shared demo seed its second customer (22 Aug): both customers pointed at
-- the LSP's own account id and the second insert vanished into ON CONFLICT DO NOTHING.
('customer_relationships_lsp_account_id_customer_account_id_key', 'customer_relationships', '*',
 'That counterparty account is already registered as a customer of this account. Open the existing customer instead of creating a second record for it.',
 null)

on conflict (constraint_name) do update set
  relation = excluded.relation,
  field    = excluded.field,
  message  = excluded.message,
  example  = excluded.example;
