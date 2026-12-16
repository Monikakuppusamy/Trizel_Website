-- 105 · DEC-19 / ADR-017 · the second step of a phone sign-in, registered before it ships.
--
-- A phone number is unique per TENANT, not globally: migration 051's field_personas_account_phone_uq
-- is UNIQUE (account_id, phone) WHERE phone IS NOT NULL. Two accounts may therefore each register the
-- same handset, which is an ordinary thing in road feeder service rather than a corrupt state, and
-- /auth/otp/request resolved it with `rows[0]` off an unordered scan. The driver was signed into
-- whichever row the heap surfaced first and RLS then scoped everything downstream correctly to the
-- WRONG company, which is the worst shape the defect could take: no policy is violated and nothing
-- looks broken.
--
-- ADR-017 decided that case is ASKED, never guessed, and asked only after the one-time code has been
-- accepted, so that /auth/otp/request keeps answering identically whether a number matches zero, one
-- or several tenants. /auth/otp/verify answers an ambiguous number with 409 and a single-use
-- selection ticket instead of a session; this route takes the ticket plus the company the driver
-- named and issues the session on that tenant.
--
-- WHY IT IS HERE AT ALL. packages/domain/tests/pltNegativePaths.integration.test.ts derives every
-- HTTP path from the source and fails in BOTH directions, so this row is not documentation: the
-- route does not ship without it. It is the same gate migration 103 wrote its /doc/upload row for.
--
-- WHY NO PERMISSION (rule 16). Like the four rows beside it in 063, this is a PRE-authentication
-- route: there is no session, so there is no role to ask has_permission about and nothing for RLS to
-- act on. Its gate is the selection ticket, which is minted only after a correct code and carries
-- the candidate list recorded at that moment, so it cannot be pointed at a tenant the number is not
-- registered with. The authorisation that matters happens the instant the session exists, against
-- the account_id the driver chose, and every policy downstream is unchanged.
--
-- RANGE ORDER (rule 9): references public.trz_write_paths (063) only. LOWER than 105.

insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values
('/auth/otp/select', 'POST', '', 'platform', 'public', true, '{}', '{}',
  'DEC-19 / ADR-017 · completes a sign-in for a number more than one tenant has registered. Takes the single-use selection ticket minted by /auth/otp/verify plus the chosen account_id, which must be one of the candidates recorded when the code was accepted, and issues the session on that tenant. Pre-authentication, so no permission applies; /auth/otp/request is unchanged and still answers identically for an unknown, a single-tenant and a multi-tenant number.')
on conflict (path_key, method, command) do update
  set required_permissions = excluded.required_permissions, note = excluded.note;
