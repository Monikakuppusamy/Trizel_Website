# 07 — Mobile and Offline Architecture

**Version:** 1.0 · 18 August 2026
**Status:** PROPOSED — **architecture decision required**
**Consolidates:** the retired mobile-architecture document plus the mobile and offline sections duplicated in the Blueprint.

> **Nothing exists.** No React Native, no Flutter, no native code, no local persistence, no sync engine, no device registration, no push. This is the largest genuinely-new area in the program, the longest pole, and the only stream with a dependency outside anyone's control.

---

## 1. What this is, and what it is not

> Mobile is **not** a phone view of the desktop platform. It is a **mobile operational execution system**.

Drivers, airport staff and delivery teams are not office users browsing records. They are field operators capturing facts at the moment those facts become true — at a factory gate with no signal, on an airport apron, at a consignee's dock. The application's job is to let them record what happened and guarantee it survives.

**Offline is not an error state.** It is a normal operating condition. The client is explicit: industrial estates, factory premises and domestic airports in India frequently have no connectivity, and offline capability is non-negotiable.

---

## 2. Product model — one application, multiple personas

**One app. Three field personas: driver, airport, delivery.**

Why one and not three:
- Same authentication, same sync engine, same local database, same conflict handling, same release pipeline
- One store submission per platform instead of three — this matters, see §8
- Staff change roles; one login that shows the right work is operationally simpler than three apps
- Three separate apps triples maintenance for near-zero product benefit

**The device must never assert its own role.** It presents a session; the server resolves the persona and returns the work. A compromised or modified client claiming airport privileges must fail server-side.

---

## 3. Framework decision — `DEC-04`, **DECIDED 18-Aug**

### 3.1 Decision — React Native on Expo

**React Native, on Expo (managed workflow with a development client) — decided.** `DEC-02` resolved to TypeScript on 18-Aug, which was the condition this recommendation carried. The rationale that made it conditional is now the rationale that confirms it: reuse of TypeScript domain types, validation schemas and API contracts from the shared package in `06` §2.

**Why Expo specifically, not bare React Native:** EAS Build and EAS Submit remove most of the manual toil from store release, which directly works against the biggest calendar risk in this document (§13, `R-10`). Config plugins now handle the native modules this build actually needs — camera, SQLite, background sync, push — without ejecting to bare RN. Bare RN would be chosen only if a specific native requirement emerges that a config plugin can't cover; none has.

### 3.2 The decision matrix, honestly scored

| Criterion | React Native | Flutter | Native |
|---|---|---|---|
| TypeScript / domain reuse | **Strong** | Weak | Weak |
| Offline architecture | Strong | Strong | Strong |
| Camera / POD | Strong | Strong | Strong |
| Background sync | Strong | Strong | Strong |
| Shared code across platforms | Strong | Strong | Weak |
| Platform control | Strong | Strong | Very strong |
| Maintenance burden | Moderate | Moderate | **Highest — two codebases** |
| **Existing team fit** | `TBD` | `TBD` | `TBD` |
| **Hiring** | `TBD` | `TBD` | `TBD` |

**Two criteria are unscored, and they are the two that actually decide it.** Answer them, then run the spike in §3.3. Do not decide on familiarity alone — the requirement is offline-first with camera, background sync and device security, and familiarity is a poor predictor of how a framework handles those.

### 3.3 The spike — two days, purpose now shifted

Originally scoped to settle the framework choice via the two unscored criteria in §3.2. That question is closed. **The spike still runs, but now for a more valuable reason: it is the cheapest available probe into whether offline sync is 90 hours or 300 (§12) — the single largest number risk in the whole program.**

Build, on one device, offline: capture a form, take a photo, queue both, kill the app, restore, reconnect, sync, confirm server state. Measure the friction. This is a smaller version of the vertical slice in `09` §4, buildable now because it doesn't need the real backend or repository access — it runs against a mock endpoint.

The two unscored criteria (team fit, hiring) are still worth recording from the spike as a secondary output, but they no longer gate anything.

### 3.4 Why not native

Native gives maximum platform control at the cost of two codebases — double implementation, testing, release management, bug fixing and feature-parity work. **The Broekman requirement does not currently establish a need that justifies that.**

---

## 4. The command model — the heart of the design

### 4.1 Commands, not state synchronisation

The device does **not** sync rows. It queues **intent**:

> *"Confirm pickup for LR-2026-04412: 8 pieces, 412 kg actual, E-Way Bill 3910…, photo attached, at 14:07 local."*

The server decides whether that is permitted, applies the business rules from the shared domain layer (`06` §2), and returns the result. This is why the API is the business control boundary and not a data pipe: **a driver's phone must never be able to decide whether a state transition is legal.**

### 4.2 Command record

```
operation_id       client-generated UUID — the idempotency key
device_id
user_id
entity_type / entity_id
command_type
payload
created_at         device clock
status             PENDING | SENT | ACCEPTED | REJECTED | FAILED
attempt_count
depends_on         operation_id of a prerequisite command
```

### 4.3 Why `operation_id` matters

Offline guarantees retries. Without a client-generated idempotency key, a flaky connection produces **two pickups, two weight updates, two POD photos** — and a duplicate weight update on a billing field is a revenue defect, not a UI annoyance.

The server records processed operation IDs and returns the original result on replay. **No duplicate side effect, ever.**

### 4.4 Dependency ordering

Commands are not independent. `CompletePickup` must land before `ConfirmAirportArrival` for the same LR. The queue carries `depends_on` and the engine respects it — otherwise a partially-synced device produces state transitions in impossible order and the server rejects work that was actually valid.

---

## 5. The three data states

| State | Examples | Rule |
|---|---|---|
| **Server-authoritative** | Rate cards, customers, reference data, other users' work | Read-only on device. Overwritten on pull |
| **Locally cached operational** | My assigned LRs, their current detail | Refreshed on pull; may be superseded by server |
| **Locally created pending** | Queued commands, captured photos | **Never discarded silently.** Survives app kill, device restart and reinstall-free upgrades |

The third category is sacred. If a driver captures a pickup and the app loses it, the platform has failed at the one thing it exists to do.

---

## 6. Local database — `DEC-05`, **DECIDED 18-Aug**

**A real database, not key-value storage.** Requirements: transactions, indexed queries, relational data, queued operations, durable persistence, and **migrations** (the schema will change across app versions while queued commands are still pending).

**Decision: plain SQLite**, via a maintained Expo-compatible binding, with a schema we own — mirroring the command record shape in §4.2, not a generic ORM's opinion of it.

**Why not WatermelonDB or Realm**, both strong general-purpose choices elsewhere: this program already designed a custom sync engine — command queue, operation IDs, dependency ordering, server-authoritative conflict resolution (§4, §7, §8). WatermelonDB and Realm both ship *their own* opinionated sync layer as their main selling point. Adopting one would mean either fighting it to make room for the architecture already decided, or quietly running two sync philosophies at once. Plain SQLite gives full control over exactly what gets written and when, with no competing framework underneath.

Explicitly **not** AsyncStorage or equivalent for operational records.

---

## 7. Sync engine

### 7.1 Pull

```
Device sends sync_cursor → server returns changes since cursor → applied in ONE local transaction → cursor advanced
```

**Atomic.** A partial pull that half-applies leaves the device in a state no code path expects. Either the whole batch lands and the cursor advances, or nothing does.

The server needs a **change log** — a per-tenant, monotonically ordered record of what changed — so the cursor means something. This is the same append-only event stream from `05` §4.3, read from a different angle.

### 7.2 Push

Queued commands drain in dependency order with exponential backoff on transient failure. Network detection triggers a drain attempt; a periodic timer catches the cases where the OS lies about connectivity.

### 7.3 Sync indicator — a functional requirement

The client requires it: **online / offline / syncing, visible at all times**, plus the pending queue visible to the user.

This is not decoration. A driver who cannot tell whether their pickup has been recorded will either re-enter it or assume it is safe when it is not. Make pending work countable and visible.

---

## 8. Conflict resolution — `DEC-06`

### 8.1 Two positions to reconcile

| Source | Position |
|---|---|
| **Client scope** (`01` §18.1) | Last-write-wins on non-critical fields; **flag for manual review on weight and billing fields** |
| **Retired architecture** | Server-authoritative; never blind last-write-wins; explicit rejection surfaced to an operator |

These are broadly compatible — the client's "flag for manual review" *is* rejection-with-escalation — but they must be reconciled explicitly rather than left to whoever writes the code first.

### 8.2 Recommended policy

1. **Server is authoritative.** The device proposes; the server disposes.
2. **Non-critical fields** — later timestamp wins, no escalation. Notes, contact details, non-billing metadata.
3. **Critical fields — weight, charges, billing references, status transitions** — the server applies its rules. If the command conflicts with state that has moved on, it is **REJECTED with a reason**.
4. **A rejected command is never silently dropped.** It surfaces to the operator with what was attempted, what the current state is, and what to do. It stays in the queue as `REJECTED` until acknowledged.
5. **Never blind last-write-wins on anything that reaches an invoice.**

### 8.3 The example that drives the design

A driver captures 412 kg offline. Before the driver syncs, the airport team captures the airline-confirmed 430 kg. Chargeable weight — and therefore revenue — depends on which one wins.

Per `01` §5, gross actual takes precedence for billing, and the airport capture is the airline-confirmed figure. But **that is a business rule, not a technical default**, and it is unanswered as stated. Tracked as `Q-06` and `Q-12` in doc 08. Whatever the answer, both values and both actors must remain in the event history — see `05` §4.3, `WEIGHT_UPDATED` then `WEIGHT_CORRECTED`.

---

## 9. Field module scope

| Module | Screens | Captures |
|---|---|---|
| **Driver** | My Pickups Today · LR Detail | Actual pieces, actual gross weight, customer invoice numbers, **E-Way Bill numbers (manual)**, part numbers and quantities, pickup confirmation with timestamp |
| **Airport** | Arrivals Today · Weight Confirmation · MAWB Entry | Airline-confirmed actual weight with chargeable weight recalculated and displayed, arrival confirmation, **MAWB number — which triggers pre-alert generation** |
| **Delivery** | My Deliveries Today · Delivery Confirmation · POD Received | Actual delivery date, recipient name, **POD photograph**, POD-received marking |

**Design rule: the driver must not see an ERP.** Large targets, minimal fields, one obvious action per screen, works in sunlight, works one-handed, works with gloves on.

---

## 10. Photo pipeline

POD photographs are captured offline, queued, compressed, uploaded on reconnect, and stored under **the same access control as the LR they belong to**.

Considerations: storage budget per device before upload · retry on partial upload · what happens when a device is wiped with photos still queued · retention policy.

---

## 11. Device management

- **Registration** — device id, user, platform, app version, OS version, last seen, status
- **Remote revocation** — drivers are often contractors using personal handsets carrying customer consignment data. Losing a driver must not mean losing control of the data
- **Version floor** — the server must be able to refuse a client too old to be trusted with current business rules
- **Session handling** — long-lived enough to survive a shift with no signal, revocable immediately

---

## 12. Estimate challenge

`02` §3.3 records the position. Restated here because it is the single largest number risk in the program:

**Offline capture and synchronisation is estimated at 90 hours (11 days).** The specification above — command records, operation IDs, idempotency, dependency ordering, sync cursors, atomic local sync, a server change log, rejection UX and version control — is a **sync engine**. An independent estimate of the same specification is approximately 300 hours.

**Do not resolve this by argument.** Resolve it by building the vertical slice in `09` and measuring. Finding out in week three is survivable; finding out in week ten is not.

---

## 13. App-store dependency — start in week one

Store review is a **third-party queue on the critical path to an October go-live**, and it needs Apple and Google developer accounts under a named legal entity.

**Entity decided 18-Aug: SVaaN.** `Q-13` closed on that point.

**Open refinement — distribution method.** These are internal field-ops tools for Broekman's drivers, airport staff and delivery teams — not public consumer apps. Two paths:

| Path | What it is | Effect on the critical-path risk above |
|---|---|---|
| Public store listing | Standard Apple Developer Program + Play Console, app goes through public review | Full review queue applies. This is the risk `R-10` was written about |
| **Private/enterprise distribution** | Apple Business Manager **Custom Apps for Business** + Android **Managed Google Play**, distributed only to Broekman's own managed devices | No public listing, no public review queue. This can remove most of `R-10`'s calendar exposure entirely |

**Recommendation: pursue private distribution first.** It fits the actual use case better than a public listing does, and if it works it converts the biggest un-recoverable calendar risk in the program into a non-issue. Confirm device management approach with Broekman (are driver phones BYOD or company-issued and enrollable in Apple Business Manager / Android Enterprise?) before committing — that answer decides which path is actually available.

This remains the one item where no amount of engineering effort can recover lost calendar time if the public path turns out to be the only option. Start the account and distribution-method conversation now, in parallel with the spike in §3.3.
