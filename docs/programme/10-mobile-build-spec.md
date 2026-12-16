# 10 — Mobile Build Specification

**Version:** 1.0 · 19 August 2026
**Status:** BUILD-READY — implementable today, no repository access required
**Relates to:** `07` (architecture and decisions) · `01` §6, §18 (requirement) · `09` Phase 2b

> **Why this document exists.** `07` records the mobile *decisions*. This one is what an engineer
> opens on Monday morning. Everything here is derivable from the client requirement and our own
> decisions, so **none of it waits on `BLK-01`.** The device-side database is ours entirely and has
> no relationship to Trizel's schema; the command payloads come from the LR lifecycle, which is
> fully specified in `01` §6.1.

---

## 1. What is genuinely unblocked

| Work | Blocked by repo access? | Why not |
|---|---|---|
| Offline spike (§6) | **No** | Runs against a mock endpoint |
| Local SQLite schema (§4) | **No** | Device-side only. Nothing to do with Trizel's schema |
| Command catalogue (§3) | **No** | Derived from the LR lifecycle in `01` §6.1 |
| Conflict classification (§5) | **No** | Our decision, `DEC-06` |
| Expo skeleton, navigation, EAS profiles | **No** | Scaffolding |
| Mobile UX flows | **No** | `01` §18 specifies every screen and field |
| Failure test matrix (§7) | **No** | Scenarios, not integrations |
| Store distribution (§8) | **No** | Apple, Google and Broekman IT · not Trizel |
| Auth against Supabase | **Partly** | Standard Supabase Auth can be prototyped; final wiring needs the project |
| Real API integration | **Yes** | Needs endpoints and schema |
| Push notification wiring | **Partly** | Expo/FCM/APNs setup can start; server trigger needs the backend |

**Roughly 70% of the mobile stream can start before access lands.**

---

## 2. The mental model

The device does not sync rows. It queues **intent**, and the server decides.

```
Field action → command written to local queue (survives app kill)
             → drained in dependency order on reconnect
             → server applies business rules
             → ACCEPTED (state advances) or REJECTED (surfaced to operator)
```

Three data states, per `07` §5:

| State | Examples | Rule |
|---|---|---|
| Server-authoritative | Rate cards, customers, reference data | Read-only. Overwritten on pull |
| Locally cached operational | My assigned LRs | Refreshed on pull, may be superseded |
| **Locally created pending** | Queued commands, captured photos | **Never discarded silently** |

---

## 3. Command catalogue

Derived from `01` §6.1 (twelve states) and §18.2–18.4 (three field modules). Every command carries `operation_id`, `device_id`, `user_id`, `captured_at` (device clock) and `app_version` — omitted below for brevity.

| Command | Persona | Precondition | Result state | Payload | Conflict class |
|---|---|---|---|---|---|
| `ConfirmPickup` | Driver | `ASSIGNED` | `PICKED_UP` | `lr_id`, `actual_pieces`, `actual_gross_weight`, `customer_refs[]` | **CRITICAL** |
| `UpdateCustomerRefs` | Driver | `ASSIGNED` \| `PICKED_UP` | unchanged | `lr_id`, `customer_refs[]` | **CRITICAL** |
| `ConfirmAirportArrival` | Airport | `IN_TRANSIT_AIRPORT` | `AT_AIRPORT` | `lr_id` \| `master_shipment_id` | non-critical |
| `ConfirmAirlineWeight` | Airport | `AT_AIRPORT` | unchanged | `lr_id`, `airline_confirmed_gross_weight` | **CRITICAL** |
| `AssignMAWB` | Airport | `AT_AIRPORT` | unchanged | `master_shipment_id`, `mawb_number` | **CRITICAL** |
| `ConfirmDelivery` | Delivery | `OUT_FOR_DELIVERY` | `DELIVERED` | `lr_id`, `delivered_at`, `recipient_name` | **CRITICAL** |
| `CapturePOD` | Delivery | `DELIVERED` | unchanged | `lr_id`, `photo_operation_id` | non-critical |
| `MarkPODReceived` | Delivery | `DELIVERED` | `POD_RECEIVED` | `lr_id`, `pod_received_date` | non-critical |

### 3.1 `customer_refs[]` shape

Per `01` §18.2, this repeats per customer invoice received at pickup:

```
{ customer_invoice_number, e_way_bill_number, part_numbers[], quantities[] }
```

E-Way Bill is **manual text entry**. No OCR in Phase 1A.

### 3.2 Rules that bind every command

1. **`operation_id` is client-generated** and is the idempotency key. Server records processed IDs and returns the original result on replay. A photo's `photo_operation_id` is the same kind of id: a random version-4 UUID made on the device. The server refuses a version-5 UUID there (HTTP 400, `reserved_operation_id`), because that space holds the ids of documents the server itself generates.
2. **The device never asserts its own persona.** It presents a session; the server resolves who it is and whether the command is permitted.
3. **`AssignMAWB` triggers pre-alert generation server-side.** The device only submits the number. It must never assume the pre-alert went out.
4. **Chargeable weight is never computed on the device.** It is recalculated server-side and returned. The device displays it, per `01` §18.4.
5. **`depends_on`** carries the `operation_id` of a prerequisite command. `ConfirmAirportArrival` for an LR must not drain before that LR's `ConfirmPickup`.

---

## 4. Local database schema

SQLite, per `DEC-05`. **This is ours entirely and has no relationship to Trizel's server schema.** It can be built today.

```sql
-- server-authoritative snapshot, overwritten on pull
CREATE TABLE cached_lr (
  lr_id TEXT PRIMARY KEY,
  lr_number TEXT NOT NULL,
  status TEXT NOT NULL,
  master_shipment_id TEXT,
  customer_name TEXT,
  pickup_address TEXT,
  consignee_name TEXT,
  consignee_address TEXT,
  planned_at TEXT,
  actual_pieces INTEGER,
  actual_gross_weight REAL,
  chargeable_weight REAL,          -- server-computed, display only
  payload_json TEXT NOT NULL,      -- full record for detail view
  server_version INTEGER NOT NULL, -- optimistic-concurrency token
  synced_at TEXT NOT NULL
);
CREATE INDEX idx_cached_lr_status ON cached_lr(status, planned_at);

CREATE TABLE cached_master_shipment (
  master_shipment_id TEXT PRIMARY KEY,
  mawb_number TEXT,
  flight_number TEXT,
  status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  server_version INTEGER NOT NULL,
  synced_at TEXT NOT NULL
);

-- the queue. NEVER cleared without an ACCEPTED or acknowledged REJECTED
CREATE TABLE command_queue (
  operation_id TEXT PRIMARY KEY,   -- client-generated UUID
  entity_type TEXT NOT NULL,       -- 'lr' | 'master_shipment'
  entity_id TEXT NOT NULL,
  command_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
     -- PENDING | SENDING | ACCEPTED | REJECTED | FAILED
  depends_on TEXT REFERENCES command_queue(operation_id),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  rejection_reason TEXT,           -- shown to the operator
  acknowledged_at TEXT,            -- operator has seen the rejection
  created_at TEXT NOT NULL,
  sent_at TEXT,
  resolved_at TEXT
);
CREATE INDEX idx_queue_drain ON command_queue(status, created_at);

CREATE TABLE photo_queue (
  photo_operation_id TEXT PRIMARY KEY,
  lr_id TEXT NOT NULL,
  local_path TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  captured_at TEXT NOT NULL,
  uploaded_at TEXT
);

CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cursor TEXT,
  last_pull_at TEXT,
  last_push_at TEXT
);

CREATE TABLE device_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  device_id TEXT NOT NULL,
  app_version TEXT NOT NULL,
  registered_at TEXT
);
```

### 4.1 Migration discipline

The schema **will** change while commands are still queued. Every migration must preserve `command_queue` and `photo_queue` contents. A migration that drops a pending pickup has lost a driver's work · treat that as a release blocker, and cover it with the test in §7.

---

## 5. Conflict classification

Implements `DEC-06`. The distinction is not cosmetic: **critical fields are the ones that reach an invoice.**

| Class | Fields | Behaviour on conflict |
|---|---|---|
| **CRITICAL** | Weights, pieces, charges, billing references, E-Way Bills, MAWB, status transitions | Server applies its rules. If state has moved on, command is **REJECTED with a reason** and surfaced to the operator. Never silently overwritten |
| **non-critical** | Notes, contact details, non-billing metadata, arrival acknowledgements | Later timestamp wins. No escalation |

**A rejected command stays in the queue as `REJECTED` until acknowledged.** It shows what was attempted, what the current state is, and what to do. This is the screen from `07` §3 that has no equivalent in any desktop system, and it is the one most likely to be under-designed.

### 5.1 The scenario to build against

Driver captures 412 kg offline. Before the driver syncs, airport captures airline-confirmed 430 kg. Both are legitimate. Chargeable weight, and therefore revenue, depends on which wins.

`01` §5 says gross actual takes precedence for billing, and the airport figure is airline-confirmed. **But that is a business rule awaiting confirmation** (`Q-06`, `T-0124`). Build the mechanism so either answer is a configuration, not a rewrite · and retain both values with both actors in the event history regardless.

---

## 6. The de-risking spike — two days

**Purpose has shifted.** It no longer chooses a framework (`DEC-04` is closed). It now exists to answer the single largest number risk in the program: is offline sync 90 hours or 300?

### 6.1 Scope

Build, on one physical device, against a **mock HTTP endpoint** — no Trizel backend:

1. A form capturing three fields and one photo
2. Write both to SQLite as a queued command
3. **Kill the app from the task switcher**
4. Reopen · queue intact, pending count visible
5. Restore connectivity
6. Drain the queue, upload the photo
7. Mock server returns `ACCEPTED` for one command and `REJECTED` for another
8. Rejected command surfaces to the user with a reason and stays until acknowledged

### 6.2 What to measure and report

| Measure | Why |
|---|---|
| Hours to working queue + replay | The core number |
| Hours lost to Expo/native config friction | Predicts the rest of the build |
| Photo upload reliability on a flaky connection | POD is the highest-value capture |
| Behaviour when the OS lies about connectivity | Drives the background-sync design |
| Effort to make the migration in §4.1 safe | Usually underestimated |

**Output:** a defended replacement for the 90-hour line, escalated immediately if materially above it. Blocking a scope conversation on this is cheaper in week one than in week ten.

---

## 7. Failure test matrix

Build these as the app is built, not after. Each has produced a real production data-loss incident in offline field apps.

| # | Scenario | Must hold |
|---|---|---|
| 1 | Capture offline, force-quit, reopen | Queue intact, nothing lost |
| 2 | Capture offline, device restart | Queue intact |
| 3 | App upgrade with pending commands | Queue survives migration |
| 4 | Same command submitted twice (flaky network) | Exactly one server-side effect |
| 5 | Commands drain out of dependency order | Server rejects, client re-orders |
| 6 | Connectivity drops mid-drain | Partial drain is safe, resumable |
| 7 | Pull interrupted halfway | Nothing applied, cursor unmoved |
| 8 | Conflicting critical field | Rejected, reason shown, queue holds |
| 9 | Device storage full during photo capture | Fails loudly, does not corrupt the queue |
| 10 | Session expires while offline | Queue held, re-auth on reconnect, then drains |
| 11 | Device wiped with photos queued | Documented, expected loss · policy stated |
| 12 | Server version older than client expects | Client refuses rather than corrupts |

---

## 8. Store distribution — start today

**This is the only work in the program where lost calendar time cannot be recovered by engineering effort.** None of it needs Trizel.

### 8.1 The critical unknown

`T-2503` · **Are Broekman's field devices company-issued and enrollable in MDM, or BYOD?**

That single answer decides whether private/enterprise distribution is available. Private distribution removes the public review queue almost entirely. BYOD forces the public path and raises `R-04` to critical. **Ask Broekman IT before anything else in this section.**

### 8.2 Sequence with lead times

| # | Item | Lead time | Owner |
|---|---|---|---|
| 1 | Confirm Broekman device / MDM model | Days | Broekman IT |
| 2 | Confirm SVaaN legal entity name **exactly as registered** | Hours | Founder |
| 3 | Obtain or confirm SVaaN D-U-N-S number | **Up to 5 business days, longer if disputed** | Founder |
| 4 | Create company-controlled Apple Account on a role mailbox, 2FA, recovery documented | Hours | DevOps |
| 5 | Submit Apple Developer Program enrolment | **2 days to 4+ weeks** | Mobile Lead |
| 6 | Submit Google Play Console organisation verification | Days to weeks | Mobile Lead |
| 7 | Data inventory → privacy policy at a public URL | Days, needs counsel | Legal |
| 8 | Bundle ID, package name, signing assets, keystore backup | Hours | Mobile Lead |

### 8.3 The three traps

1. **Entity name mismatch.** The name on the D-U-N-S record must match incorporation **character for character**. This is the most common enrolment rejection and it restarts the queue.
2. **Personal Apple Account.** Enrol on a role mailbox that survives staff change, with 2FA recovery not tied to one person's phone.
3. **Keystore loss.** Back up the Android upload keystore before first use. Lose it and the app can never be updated · only republished under a new listing.

---

## 8b. What mobile is waiting on — derived from the module graph

The app is a **Trizel product**; Broekman is tenant one. It is designed multi-tenant throughout, and
nothing in this specification hardcodes Broekman.

But the app captures **against an LR**, and that domain does not exist yet. Derived from
`nerv/data_modules.py`, mobile depends on **17 non-mobile modules, 12 of which are MISSING or UNKNOWN**.

| | Effort |
|---|---:|
| Mobile modules | **592 h** |
| Enabling server-side | **590 h** |

That 590 h is **not additional mobile cost** · LR, Master Shipment and Assignment are shared
foundation the web platform needs too. It is a **sequencing constraint**: mobile cannot progress past
its foundation until that work lands, whoever pays for it.

### The enabling chain, by dependency depth

```
d1  PLT-01 Authentication
d2  PLT-02 Tenant isolation
d3  PLT-05 Reference data · COM-01 Customers · SVC-01 Event spine
d4  PLT-04 Field roles (RBAC) · OPS-01 Booking
d5  OPS-02 Master Shipment / MAWB · OPS-07 Vehicle & Driver
d6  OPS-03 LR                    ← THE KEYSTONE
d7  OPS-08 Assignment
d9  OPS-09 Pickup
d10 OPS-10 Airport operations
d11 OPS-11 Delivery & POD
```

**`OPS-03` (the LR) unblocks more than any other module in the catalogue.** 76 hours, and everything
above depth 6 hangs off it.

**`MOB-03` (sync engine) is 260 hours · the largest single module in the whole programme**, larger
than the LR and larger than invoicing. It is the item the effort estimate costs at 90 hours.

### Sequencing implication

| Stream | Effort | Blocked? |
|---|---:|---|
| Mobile foundation · spike, shell, SQLite, command queue, conflict | ~160 h | **No** · mock endpoint |
| Mobile field modules · driver, airport, delivery | ~430 h | Yes · needs `OPS-03`, `OPS-08` |

So on the server side, prioritise **`PLT-04` → `OPS-02` → `OPS-03` → `OPS-08`** ahead of anything
financial. GST, invoicing and reporting are heavy and statutory, but **nothing in mobile waits on
them** · they can run parallel or later without holding the app up.

Regenerate this analysis after any module change:

```bash
cd nerv && python3 build.py .
```

---

## 9. Suggested order for the next ten working days

| Days | Work | Depends on |
|---|---|---|
| 1 | Ask Broekman IT the device question. Start D-U-N-S. Confirm entity name | Nothing |
| 1–2 | **Run the spike (§6)** | Nothing |
| 2 | Report the re-baselined offline estimate | Spike |
| 3–4 | Expo skeleton, navigation, EAS build profiles | Nothing |
| 3–5 | Apple and Google account submissions | Entity name, D-U-N-S |
| 4–6 | Local SQLite schema + command queue implementation (§4) | Skeleton |
| 5–8 | Mobile UX flows for three personas, plus sync indicator and rejection screen | `01` §18 |
| 6–10 | Command catalogue implementation against the mock endpoint (§3) | Queue |
| 8–10 | Failure test matrix 1–7 (§7) | Queue |
| Ongoing | Privacy policy, data inventory | Legal |

**Everything above completes without a single line of Trizel's code.** What it cannot do is connect to a real backend · that is where `BLK-01` binds, and by then the answer should have arrived.
