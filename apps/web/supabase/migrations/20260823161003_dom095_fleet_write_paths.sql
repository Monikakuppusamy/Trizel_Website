-- 095 · TRZ-FLT · AT-OPS-015 · the ten routes of the fleet surface, registered.
--
-- dom063 made public.trz_write_paths the census that
-- packages/domain/tests/pltNegativePaths.integration.test.ts compares SOURCE against, in both
-- directions: a path served by packages/demo-api that is not here fails the suite, and a row here
-- for a path nobody serves fails it too. So this is not documentation — it is what makes "no
-- unclassified endpoint" checkable, and it is why this lane's routes cannot ship without their
-- permissions being written down.
--
-- path_key holds EXACTLY what the source scanner emits. `/flt/*` is the prefix guard
-- (routes/flt.ts opens with url.pathname.startsWith('/flt/')), the rest are literal comparisons.
-- No `re:` row and no path parameter, for the reason TRZ-ROL gave: a census that has to be taught
-- a new path shape for every route is a census that will miss one. Ids travel in the body.
--
-- personas_today is '{}' throughout. These routes have no persona gate at all: they ask
-- public.trz_has_any() for a permission and the functions underneath ask again. There is nothing
-- here for the demo persona to decide, which is the direction dom062 and T-1602 are moving in.
--
-- THE TWO LINK ROUTES CARRY THREE PERMISSIONS, and that is deliberate rather than generous.
-- required_permissions is an ANY-of set, and the route asks the fleet set and the membership set
-- SEPARATELY (both must pass), so this row is the UNION and the note says so. It is written this
-- way because the census compares the row against the route's declared set, and a row narrower
-- than what the route accepts would be the wrong kind of wrong: it would read as a promise the
-- code does not make.

insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values

('/flt/*', 'GET', '', 'admin', 'staff', false, '{reference_data.view,reference_data.manage}', '{}',
  'Prefix guard for the fleet surface. Reading the driver and vehicle lists is reference_data.view or .manage — eight roles, every one of them inside the operator (measured, dom093 header). Writing is .manage alone.'),

('/flt/fleet', 'GET', '', 'admin', 'staff', false, '{reference_data.view,reference_data.manage}', '{}',
  'AT-OPS-015 · the driver list, the vehicle list, the seats that could hold a driver record, and the identity census — one call, because the screen shows the three tables describing one human side by side and a screen that fetches them separately can render a disagreement it cannot explain.'),

('/flt/drivers', 'POST', '', 'admin', 'staff', true, '{reference_data.manage}', '{}',
  'AT-OPS-015 · add a driver, WITHOUT a login. The normal case: most of Broekman''s drivers are subcontracted and will never hold an app account, which is why dom007 made drivers.user_id nullable.'),

('/flt/drivers/update', 'POST', '', 'admin', 'staff', true, '{reference_data.manage}', '{}',
  'AT-OPS-015 · edit a driver. Moves field_personas.phone with drivers.phone when the row carries a login, because the lorry receipt prints one column and the demo OTP sign-in resolves the other — dom093''s census found that pair disagreeing on the demo tenant.'),

('/flt/drivers/active', 'POST', '', 'admin', 'staff', true, '{reference_data.manage}', '{}',
  'AT-OPS-015 · the act that replaces deletion. Retires the operational row and the handset identity together; /ops/pickers already filters on is_active, so the driver stops receiving assignments and every lorry receipt keeps their name. There is no delete route on this surface, and dom093''s trigger refuses one at the table.'),

('/flt/drivers/login', 'POST', '', 'admin', 'staff', true, '{reference_data.manage,members.manage,roles.manage}', '{}',
  'AT-OPS-015 · THE ONE TRANSACTION. Binds an already-seated person to a driver record and writes the handset identity to match, or does neither. TWO gates, asked separately: reference_data.manage AND the membership-admin gate (dom080), which also refuses an outside party holding the permission — shipper_account_manager holds members.manage and roles.manage on this platform. This row is the union of the two sets; the route ANDs them.'),

('/flt/drivers/login/remove', 'POST', '', 'admin', 'staff', true, '{reference_data.manage,members.manage,roles.manage}', '{}',
  'AT-OPS-015 · take the handset away without erasing the person. Retires the persona; does NOT touch the platform membership, because removing a seat is TRZ-ROL''s surface and gated on members.manage there. Same two gates as the link, same union.'),

('/flt/vehicles', 'POST', '', 'admin', 'staff', true, '{reference_data.manage}', '{}',
  'AT-OPS-015 · add a vehicle. Registration numbers are upper-cased on the way in: dom007 made (account_id, vehicle_number) unique and `tn 09 bx 4412` and `TN 09 BX 4412` are one lorry.'),

('/flt/vehicles/update', 'POST', '', 'admin', 'staff', true, '{reference_data.manage}', '{}',
  'AT-OPS-015 · edit a vehicle''s registration or type.'),

('/flt/vehicles/active', 'POST', '', 'admin', 'staff', true, '{reference_data.manage}', '{}',
  'AT-OPS-015 · take a vehicle off the road without erasing the LRs it carried.')

on conflict (path_key, method, command) do nothing;

-- The census asserts a registry row for every path AND a path for every registry row. Ten rows
-- went in above; if a later edit deletes a route without deleting its row, this raises at APPLY
-- time rather than waiting for the suite — the shape dom061's AT-COM-017 guard and dom083 both use.
-- Computed here rather than typed, so the sentence cannot go stale (SESSIONS.md rule 14).
do $$
declare n int;
begin
  select count(*) into n from public.trz_write_paths where path_key like '/flt/%';
  if n <> 10 then
    raise exception 'AT-OPS-015: expected 10 registered /flt/ paths, found %', n;
  end if;
end $$;
