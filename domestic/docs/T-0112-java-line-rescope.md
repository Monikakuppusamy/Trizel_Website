# T-0112 · re-scoping the 414-hour Java line

**22 Aug 2026 · closes NERV `T-0112` · input to `BLK-08` (signed scope baseline)**

## The finding, restated

`CONF-06` is settled: **there is no Java.** Zero `.java` files, zero `pom.xml`, zero `build.gradle`
in a 4,190-file repository. `DEC-02` decided a shared TypeScript domain package inside the existing
monorepo. The priced estimate nevertheless carries **414 hours for "Java backend service" in a new
repository**, in front of the client.

`02` §4 is explicit that this line must be **struck and re-scoped, not subtracted**. The work it was
meant to buy is real; the vehicle was wrong.

## What a bottom-up estimate says

Summing the NERV tree across the backend and domain goals:

| Goal | | Hours |
|---|---|---:|
| G04 | Core Database & Domain Foundation | 186 |
| G15 | Notifications & Event Spine | 118 |
| G08 | LR Lifecycle | 107 |
| G13 | Invoice / GST / SAC / IRN | 102 |
| G06 | Rate / Charge / Cost Engine | 100 |
| G07 | Booking & Master Shipment / MAWB | 62 |
| G11 | GP & Financial Controls | 52 |
| G05 | Customer & Commercial Management | 50 |
| G10 | Airport, Delivery & POD Operations | 48 |
| G12 | Finance PO / Spend Authorisation | 46 |
| G14 | Documents, Pre-alert & DSR | 44 |
| G09 | Driver / Vehicle / Assignment | 26 |
| | **Total backend and domain** | **941** |

(25% of the 3,817-hour programme total.)

## Why "414 → 941" would be a dishonest headline

**These are not the same scope.** The 414-hour line priced *a separate Java service*. The 941 hours
above price *the entire domestic backend and domain*, much of which the original estimate carried in
**other** lines · the 120-hour API layer, and portions of the finance and operations lines.

Presenting this as a 527-hour increase would be wrong, and a client would be right to reject it.

## The correct commercial action

**Do not patch one line. Re-cut the backend section of the estimate as a whole**, replacing the Java
line and the lines that overlapped it with the NERV bottom-up, so the client sees one coherent
backend number rather than an arithmetic correction.

Two other lines must move at the same time, because they are known to be wrong:

| Line | Estimated | Re-baselined | Basis |
|---|---:|---:|---|
| Java backend service | 414 h | **struck** · absorbed into the re-cut backend section | `CONF-06`, zero Java in repo |
| Offline capture and sync | 90 h | **250 to 290 h** | Spike-measured · `offline-estimate-rebaseline.md` |
| API layer | 120 h | **re-scope needed** | Priced for three field modules only; if the API is the control boundary the web app must move onto it · `CONF-05` |

## Evidence that the TypeScript route is the cheaper one

Not an argument from preference · from measurement. In a single session on 22 Aug, the shared domain
package produced and verified:

- chargeable weight across all six mode divisors · 17 tests
- GST determination, CGST/SGST/IGST with exact rounding · 10 tests
- gross profit with disbursements excluded from revenue · 6 tests
- leg-plan derivation, table-driven · 8 tests
- the LR 12-state machine · 166 tests, exhaustive transition matrix

**224 tests passing, clean under `strict` + `noUncheckedIndexedAccess`.** These are the exact rules
that would otherwise be hand-maintained twice, in Zod and in Java, and would drift. The shared package
is not a saving on paper; it already exists and runs.

## Gate

This is commercial. It feeds `BLK-08` and needs the founder plus Nagi. **Nothing here should reach
the client until the scope baseline is signed** · external comms is the One-Gate decision.
