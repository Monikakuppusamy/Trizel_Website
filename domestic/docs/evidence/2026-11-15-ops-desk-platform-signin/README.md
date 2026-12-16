# Evidence · the operations desk on the platform sign-in · 15 November 2026

TRZ-335 (issue #380): the operations desk becomes the product front end, with real sign-in, real sign-out, the
shared navigation and security headers. CR-42 asks that each carried-over screen work in the desk with real sign-in
and have browser evidence naming the rows behind it. That is this folder.

Each screenshot is paired with the Postgres rows behind it. Every screen ran with a **real Supabase Auth access
token** for a seed account. No demo seat was used, and the API ran with demo sign-in OFF. Each request ran as that
person, with RLS in force, never as service-role.

## How these were produced

| Part | What |
|------|------|
| Code | Branch `feat/trz-335-ops-desk-v2` on `domestic/phase-1a` at `5d054616` (TRZ-334 merged), uncommitted working tree |
| Desk | The **built** desk (`vite build`, then `vite preview` on port 5274), served with the production security headers. Not the dev server |
| Sign-in | Local Supabase (`http://127.0.0.1:64321`, ES256), seed accounts from `apps/web/supabase/seed.sql` with the seed's local test password |
| API | `packages/demo-api/server.ts` on port 18936, `SUPABASE_URL=http://127.0.0.1:64321`, no `TRIZEL_DEMO_MODE`. Its start-up line reads `demo sign-in OFF · Supabase tokens ON` |
| Database | `trz335_review`, a throwaway copy holding the local schema, every migration up to dom175, `scripts/seed-demo.sql`, and the `locations` reference list copied from the local database. The two seats below exist only in this copy. The developer's own local database was not written to |

**Seats:**
- `member@trizel.ai` (`a5000000-0000-0000-0000-000000000005`): `lsp_operations_manager` at Broekman Demo (`e73879c9…`) and at Other LSP Demo (`8d912e76…`).
- `admin@trizel.ai` (`a1000000-0000-0000-0000-000000000001`): has a verified authenticator (TOTP) factor in the seed, and an `lsp_operations_manager` seat at Broekman Demo.
- `test@trizel.ai` (`83d3ddc0-1a19-44d7-acc1-4631a05d330f`): a real account with no domestic seat.

**Reproduce:**

```bash
# domestic/packages/ui-harness/.env.local holds VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (local values, git-ignored)
TRIZEL_TEST_DB=<db> PORT=18936 SUPABASE_URL=http://127.0.0.1:64321 npx tsx packages/demo-api/server.ts
npx vite build --config packages/ui-harness/vite.ops.config.ts
TRIZEL_OPS_API=http://127.0.0.1:18936 npx vite preview --config packages/ui-harness/vite.ops.config.ts
# http://localhost:5274/ops.html
```

## Sign-in, company and sign-out

| # | Screenshot | What it shows | The rows behind it |
|---|------------|---------------|--------------------|
| 1 | `01-sign-in.jpg` | The platform sign-in: email and password of the Trizel account. No demo seat is offered | None. The bundle carries no demo seat strings (`productionBundle.test.ts`) |
| 2 | `02-choose-company.jpg` | `member@trizel.ai` holds two seats, so the API answers `GET /auth/me` with 409 `account_selection_required` and the desk lists both companies | `accounts_memberships`: two rows for `a5000000…05`, both `lsp_operations_manager` |
| 3 | `03-control-tower-user-menu.jpg` | Broekman Demo chosen. The control tower shows 55 LRs, 8 flights and 4 bookings to convert. The user menu reads Member User · Operations · Broekman Demo, with **Switch company** and **Sign out** | `house_records`: 55 rows for Broekman Demo, 1 for Other LSP Demo. The API log reads `TOKEN operations (lsp_operations_manager) @ e73879c9` for each request |
| — | (no screenshot) | Switch company to Other LSP Demo: the board shows 1 LR in progress. Switching back to Broekman shows 55 again. The company travels as `x-account-id`, and the API checks it against the person's own seats | API log: `@ 8d912e76` while on Other LSP Demo |
| 13 | `13-no-seat-refused.jpg` | `test@trizel.ai` signs in correctly but holds no operations seat. Refused, and the password box is cleared | Supabase audit log: `login`, then `logout` for `83d3ddc0…`, within the same second. `auth.sessions` for that user stayed at 2 (both older), so no session was left behind |
| 14 | `14-authenticator-step.jpg` | `admin@trizel.ai` has an authenticator app. After the password, the desk asks for the six-digit code before it calls the API at all | `auth.mfa_factors`: one verified TOTP factor. Earlier the same day a wrong code was refused ("That code did not match") and the right code signed in. That session was recorded in `auth.sessions` with `aal = aal2`. "Use another account" ended the half-finished aal1 session: `auth.sessions` for that user went from 1 to 0 |
| — | (no screenshot) | Sign out from the user menu (member) | `auth.sessions` for `a5000000…05` went from 4 to 3. Supabase logged an audit event `logout`, actor `member@trizel.ai`, at 2026-11-15 04:28:25 UTC |

## The screens carried over from the former port row (CR-42)

| # | Screen | Screenshot | The rows behind it |
|---|--------|------------|--------------------|
| 3 | Control tower | `03-control-tower-user-menu.jpg` | Flights AI-406, 6E-336, AI-717, 6E-7234, 6E-332, AI-202, AI-505 and AI-101, each with its job number (JOB/26/000001 to 000008, dom139). "Needs a decision" lists BLIS/MAA/26/001022, 000977 and 001021 (POD overdue) |
| 4, 5 | Take a booking, then the bookings inbox | `04-take-a-booking-form.jpg`, `05-booking-in-inbox.jpg` | **Written through the desk:** `bookings` row `81d0eb28-4265-44d4-a585-3cabb9dbbba2`: account Broekman Demo, customer Bharat Forge Components, `source = ops`, `status = requested`, AMD (Gujarat) → BOM (Maharashtra), 3 pcs, 42 kg, PO `TRZ335-EV-001`. `domain_events` 109 `BOOKING_CREATED`, `actor_user_id = a5000000…05`. `processed_operations`: `CreateBooking ACCEPTED`. The inbox went from 4 to 5 waiting, and the new row is marked "Taken by ops" |
| 12 | Draft LR form | `12-new-lr-form.jpg` | Customer list and airport list (`locations`: 74 rows, 23 airports) loaded from `/ops/reference` |
| 6, 7 | LR detail: put on a flight | `06-lr-before-put-on-flight.jpg`, `07-lr-put-on-flight.jpg` | **Written through the desk:** BLIS/MAA/26/000951 linked to AI-505 (JOB/26/000003). `domain_events` 110 `LR_LINKED_TO_MASTER`, actor `a5000000…05`, `source = web`. `processed_operations`: `LinkToMaster ACCEPTED`. AI-505 went from 4 to 5 LRs (`11-master-shipments-list.jpg`) |
| 8, 9 | LR detail: a status transition, and the money panel | `08-lr-picked-up-money-panel.jpg`, `09-lr-truck-left-for-airport.jpg` | **Written through the desk:** BLIS/MAA/26/000972 moved from `picked_up` to `in_transit_airport` with "Truck left for the airport". `domain_events` 111 `TRUCK_DEPARTED`, actor `a5000000…05`. `processed_operations`: `DepartForAirport ACCEPTED`, account Broekman Demo. The money panel: revenue ₹7,862.00 on 4 sell lines, cost ₹5,266.00 on 3 buy lines, GP ₹2,596.00 (33.0%). Earlier the same day, BLIS/MAA/26/000977 showed GP ₹1,092.00 (32.4%) |
| 11 | Master shipment list | `11-master-shipments-list.jpg` | 8 flights: 3 waiting for a MAWB (AI-101, AI-505, AI-202) and 5 with one |
| 10 | Master shipment detail, with the MAWB and the pre-alert reader | `10-master-detail-6E-336.jpg` | `master_shipments` 6E-336, JOB/26/000005, `mawb_number = 098-44556600`, 4 LRs (000974, 000975, 000977, 000979), each with its pre-alert GENERATED |

## Security headers

`security-headers-built-desk.txt` holds the response headers of `ops.html` from the built desk. The content security
policy has no `unsafe-inline` and no `unsafe-eval`. `connect-src` allows only the desk's own origin and the Supabase
project, and `frame-ancestors` is `'none'`. The headers also include `X-Frame-Options: DENY`, `nosniff`,
`Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`.

The desk was used for this whole run under that policy. The browser console showed no policy violation; its only
error line was the expected 409 that opens the company picker. The brand fonts (Space Grotesk, Inter and JetBrains
Mono) loaded from Google Fonts as the policy allows.

## Observations for the reviewer

1. **A page reload used to leave the Supabase session alive.** The tokens are kept in memory only, so a reload
   returned to sign-in without a revoke call, and the orphaned refresh token stayed valid at Supabase until it expired
   or was used. (member's session count was 4 before this run's sign-out partly for this reason.) **Fixed after
   review, 19 Nov:** the desk now signs out on `pagehide` (a reload, a closed tab, navigating away), sending the
   revoke with `keepalive` so it outlives the page (`endSessionOnPageHide`, `session.ts`). The screenshots above were
   taken before this change.
2. **Corrected 19 Nov.** This note first said the API "accepts any valid token". That was wrong. At the reviewed
   commit an aal1 token for a person with an authenticator app was refused, but only as a side effect: the
   platform's MFA policies (`restrict_mfa_*`, which use `public.is_mfa_compliant()`) hide that person's memberships,
   so the API found no seat and answered 403 `no_domestic_seat`. The desk itself never calls the API on such a token.
   **Fixed after review, 19 Nov:** the API now checks this itself, by the same rule as the web app: a person with a
   verified authenticator factor must present an aal2 token, or every route answers 403 `mfa_required`. Pinned in
   `packages/demo-api/supabaseSession.integration.test.ts`.
3. **Pre-existing, not from this change:**
   - the green "Booking recorded" banner stays on screen while moving to other views (`07`);
   - the draft LR form's pickup-date placeholder reads 2026-08-23 (`12`);
   - routes on seeded LRs show "— → —" because the seed's LRs carry no airports.
