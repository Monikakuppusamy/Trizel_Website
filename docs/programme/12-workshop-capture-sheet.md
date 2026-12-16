# 12 · Broekman workshop capture sheet

**Purpose:** the invite promises every answer written into the build specification the same day and
sent back for confirmation. This is the sheet that makes that promise mechanical. Fill it in the
room; the filled version becomes the decision-log entries for `Q-04` to `Q-12`.

**Format per question:** the question as asked · the answer in THEIR words (verbatim where possible)
· the example they gave · what it changes in the build · confirmed by (name, role) · open follow-up.

---

## Session 1 · Operations

### Q-04 · What is an LR?
- Asked as: one truck, three customers, one airport run: how many LRs?
- Their answer:
- Their example (ideally a real LR they brought):
- Build consequence: defines `house_records` grain → unblocks migration 2c, `OPS-03`, every field module's real API
- Confirmed by:
- Follow-up:

### Q-05 · One LR, one customer? Can an LR ride two flights?
- Asked as: part-loads, reroutes, transhipment
- Their answer:
- Build consequence: `house_records.master_shipment_id` FK vs a join table → unblocks `AssignMAWB` linkage
- Confirmed by:
- Follow-up:

### Q-06 · Which weight do you bill on?
- Asked as: booked / driver-captured / airport-captured / airline-confirmed
- Their answer:
- Build consequence: which capture writes `chargeable_weight`; the other three become audit trail. Today the device computes NOTHING (held deliberately)
- Confirmed by:
- Follow-up:

### Q-12 · Offline conflict, in your words
- Asked as: driver 412 kg offline, airport 430 kg before sync. Who wins, who is told, what does the driver see?
- Their answer (verbatim · this becomes the on-screen copy):
- Build consequence: conflict-class wording in the rejection-resolution screen (`AT-MOB-017`), DEC-06 policy text
- Confirmed by:
- Follow-up:

**Also collect in Session 1:** three or four BLIS-printed LRs → photograph → `AT-OPS-016` numbering convention research closes from real samples.

## Session 2 · Accounts

### Q-07 · When is revenue final? Late costs?
- Their answer:
- Build consequence: GP restatement vs provision → `FIN-03` finality rule, `grossProfit.ts` stays compute-only until answered
- Confirmed by:
- Follow-up:

### Q-08 · What consumes a PO?
- Asked as: invoice issued / accepted / paid; disputed or credited invoices
- Their answer:
- Build consequence: drawdown ledger entry trigger → unblocks `FIN-05` and the `exhausted` transition the service currently REFUSES
- Confirmed by:
- Follow-up:

### Q-09 · Invoice trigger and who may pull it
- Asked as: POD / delivery / month-end / manual; consolidated customers: their calendar or ours?
- Their answer:
- Build consequence: `FIN-07` invoice generation trigger + permission
- Confirmed by:
- Follow-up:

### Q-10 · PO exhausted mid-shipment: stop or continue?
- Their answer:
- Build consequence: hard block vs warning in operations; two different builds
- Confirmed by:
- Follow-up:

### Q-11 · Which GSP, integrated or IRN-ready?
- Their answer:
- Build consequence: `FIN-08` IRN integration scope, external account + lead time on the timeline
- Confirmed by:
- Follow-up:

**Also collect in Session 2:** one customer invoice with its PO trail; the name of whoever signs the scope (`Q-15`).

---

## Same-day close-out (owner: SVaaN)

1. Transcribe answers above into `08-decision-register.md` as DEC entries, status **PENDING CONFIRMATION**
2. Send the filled sheet back to both session leads with one line: "reply 'confirmed' or correct anything"
3. On confirmation: flip to DECIDED, un-gate the dependent atomic tasks in `nerv/data_atomic.py`, regenerate the scoreboard
4. Any question they could not answer in the room gets a named owner and a date, not a blank
