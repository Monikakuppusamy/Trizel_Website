-- dom153 · the desk shell · register the three paths it adds in public.trz_write_paths.
--
-- The AT-PLT-015 census (packages/domain/tests/pltNegativePaths.integration.test.ts) scans the demo API's
-- source for every HTTP path it serves and fails when one is not registered here, in either direction.
-- The shell lane added three:
--
--   POST /auth/logout        sign out for real: revokes the refresh token and ends the access tokens minted
--                            from it. 'public', like /auth/login and /auth/refresh beside it: it is NOT behind
--                            the bearer check, on purpose, so a tab whose access token has already expired
--                            can still sign out. Holding the refresh token (or the live bearer) is the proof
--                            of ownership; both are unguessable. Always 200 and idempotent, so it reveals
--                            nothing about which tokens exist.
--
--   GET  /auth/me            what the signed-in seat is and what the server will let it do: display name, a
--                            plain role label, the tenant's name, a permission COUNT, and the flags the
--                            screens use to hide buttons the routes would refuse. See the audience note.
--
--   GET  /fin/billable-lrs   the raise-invoice picker (the screen used to ask a clerk to type a UUID). It lists
--                            the LRs generateIndividual would accept right now, by the same rules.
--
-- THE AUDIENCE OF /auth/me IS THE ONE JUDGEMENT HERE. The column offers three labels and none of them is
-- "any signed-in seat, its own data only": 'public' means no session exists (false: it needs a bearer),
-- 'customer' means served from routes/portal.ts alone (the one-file rule in buySideConfidentiality.test.ts
-- exists to stop a cost leaking through a handler that also answers staff questions, and /auth/me is a
-- session-self-description in server.ts, not a portal handler), and 'staff' means "a session belonging to
-- a member of the operator's account". 'staff' is the closest honest label and the only one that does not
-- misdescribe the route's mechanism. It is NOT a claim that a customer cannot reach it: the portal's own
-- user menu calls it, and a customer principal gets only its own seat (its own company's name, its own
-- permission count, `modules` = ['portal']). It returns no other person's data and no money: asserted by
-- packages/demo-api/authMe.test.ts (no database, so it cannot skip) and shellAuth.integration.test.ts, which pin the exact key set the response may carry.
-- It requires no permission, like /plt/whoami (the same sentence there: any signed-in session may ask about
-- itself); personas_today is empty for the same reason, and an empty array is the recorded decision.
--
-- /fin/billable-lrs (RULE 16: the grant list, not the name). It requires one of invoices.create or
-- invoices.admin, exactly what invoiceService asserts before it raises a draft (CREATE_PERMISSIONS), and the
-- route makes that check itself with the same has_permission query, so a seat without it is refused 403 and
-- sees no LR. `customer` DOES hold invoices.create in role_permissions, so the permission alone would admit a
-- customer principal; routes/fin.ts refuses it at the door with DESK_PERSONAS for the whole /fin/ prefix
-- (measured: coastal gets 403), and the persona gate is recorded here in words, not in personas_today, which stays empty like every other /fin route row (the census compares that column only for commands). The tenant is the session's account,
-- never a query parameter.
--
-- RANGE ORDER (rule 9): references public.trz_write_paths (063) only. LOWER than the later registry files.
-- IDEMPOTENT: on conflict do nothing, so a second apply, or another lane registering the same key first,
-- changes nothing.

insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values
('/auth/logout', 'POST', '', 'platform', 'public', true, '{}', '{}',
  'Sign out: revokes the refresh token and ends every access token minted from it. Not behind the bearer check, so an expired tab can still sign out; the refresh token or the live bearer is the proof of ownership. Always 200 and idempotent, so it reveals nothing about which tokens exist.'),
('/auth/me', 'GET', '', 'platform', 'staff', false, '{}', '{}',
  'The caller''s own seat: display name, plain role label, tenant name, permission count and the flags the screens use to hide buttons the routes would refuse. Any signed-in session may ask about itself, a customer principal included (the portal user menu), and it returns only that seat''s own data and no money. Labelled staff because that is the closest honest value; there is no label for any signed-in seat.'),
('/fin/billable-lrs', 'GET', '', 'finance', 'staff', false, '{invoices.create,invoices.admin}', '{}',
  'The raise-invoice picker: the LRs generateIndividual would accept now (billing customer, route states, per-LR invoicing, trigger status, not already linked, valid charge lines), searchable by LR number, customer or consignee. The route asserts the same permission invoiceService asserts before it raises a draft, and refuses a seat without it. Tenant is the session''s account. A customer principal holds invoices.create but is refused at the door by the desk persona gate.')
on conflict (path_key, method, command) do nothing;
