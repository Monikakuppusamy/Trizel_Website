# 18 · Three decisions only the founder can make

Written 23 August 2026. Each of these has been sitting in `docs/08` as a recorded conflict, which
tells you a problem exists and nothing about what to do. This says what is actually at stake, what
each option costs, and what I would do.

One of them has a deadline that is not ours: **D-2 decides what a legally valid invoice says.**

---

## D-1 · Vendor categories · four, or four and "other"

### The question
Two documents in the programme disagree, and both are ours.

`docs/01-requirement-baseline.md` §10, line 187, verbatim:

> "Vendor buy rates for airlines, pickup transporters, delivery transporters, interbranch providers
> **and other service providers**, with validity windows."

The atomic register (`AT-COM-004`) says "exactly the four specified categories" and names them.

### What is built
TRZ-COM read `docs/01` and shipped **five** values as a text column with a CHECK, the fifth being
`other`. TRZ-VEN followed the register, converted it to a proper enum and **removed `other`**.
Zero rows had ever used it, and the migration refuses to run if an environment carries one.

So today Trizel can classify a vendor as an airline, a pickup transporter, a delivery transporter
or an interbranch provider, and nothing else.

### What that costs
Broekman cannot file a customs broker, a warehouse, a packing contractor, a fumigation service, an
insurance provider or a handling agent. Each of those is a real air-freight cost line. If any of
them exists in their vendor master today, the data has nowhere to land.

The reverse cost is real too: `other` is where categorisation goes to die. A category that means
"none of the above" gets used for everything, and the buy-side reporting that the four exist to
support stops being able to answer anything.

### The options

| | What it means | Cost |
|---|---|---|
| **A · Four, as built** | Broekman classifies every vendor into one of the four | If they have vendors that fit none, they cannot be recorded until we add a category |
| **B · Add `other` back** | A fifth catch-all | Reporting by category degrades to whatever proportion lands in `other`. One migration to add, and enum values cannot be removed later |
| **C · Ask Broekman for their actual vendor list** | Count what they really buy from, then decide | A day of delay, and the answer is durable |

### Recommendation: **C, then A or a named fifth**
This is a question with a factual answer that nobody has asked. Broekman has a vendor master. One
export of it settles whether the four cover their spend, and if it does not, it names the fifth
category rather than inventing `other`.

If you would rather not spend a Broekman ask on it, take **A**. Adding a category later is one
small migration; removing `other` once people have used it is a data-cleaning exercise.

**What I need from you:** either the vendor list, or a decision to ship four. Nagi is the natural
route for the question, and it sits alongside the 13-versus-8 report count as a second small thing
worth asking in the same conversation.

---

## D-2 · GST place of supply · our document disagrees with the Act

**This is the one with a real deadline, because it decides what a tax invoice says.**

### The question
`docs/01` §13.1 states the rule as code:

```
IF origin_state == destination_state:   CGST + SGST   (each = rate ÷ 2)
ELSE:                                   IGST          (= full rate)
```

That is an **origin-versus-destination** test, and the build implements it by setting the place of
supply to the destination state.

**IGST Act section 12(8)(a)** determines the place of supply for transportation of goods, where
the recipient is a **registered** person, as **the location of that recipient**. Not the
destination of the goods.

### They give opposite answers on data that is already seeded
Supplier is in Tamil Nadu. LR `000983` runs Tamil Nadu to Telangana, billed to a customer who is
registered in Tamil Nadu.

- **§13.1** · origin TN, destination TG, different → **IGST**
- **s.12(8)(a)** · place of supply is the recipient's state, TN; supplier is TN; same → **CGST + SGST**

One of those invoices is wrong. Not a rounding difference: a wrong head of tax means the customer
cannot claim the credit, and correcting it after issue means a credit note and a reissue against a
statutory series.

### What is built
TRZ-GST **did not change the tax basis**, because contradicting a client requirement document is
not an engineering decision. What it did instead:

- `state_of_supply` is now a real, constrained column on the customer rather than an unvalidated
  JSONB blob
- the renderer emits a warning naming **both** rules whenever they disagree, with a test proving
  the warning appears

So the machinery to switch is in place and the disagreement is visible rather than silent.

### The options

| | What it means | Cost |
|---|---|---|
| **A · Follow the statute** | Place of supply is the registered recipient's state | Contradicts our own `docs/01`, which Broekman may have read. One migration and a re-run of the invoice tests |
| **B · Follow §13.1** | Keep origin-versus-destination | Simple, matches what is written, and may issue invoices under the wrong head of tax |
| **C · Put both in front of a chartered accountant** | Get it settled by someone qualified | A day or two, and it is the only option that ends the question |

### Recommendation: **C, and I would not ship an invoice to a real customer before it lands**
I am not a tax adviser and this decides a statutory document. What I can tell you is that the
conflict is real, it is not theoretical, and it fires on data we already have.

My reading is that **A is very likely correct** · section 12(8) is the specific provision for goods
transport and a specific provision governs over a general framing. But "very likely" is not the
standard for something a customer files an input-credit claim against.

`docs/01` §13.1 is our document, not Broekman's requirement. Correcting it is not a scope change.

**What I need from you:** the two paragraphs above are enough to put in front of a CA. Give me the
answer and the change is one migration plus a test update. Until then every generated invoice
already carries a placeholder banner for the unrelated GSTIN reason, so nothing is going out.

---

## D-3 · The role hierarchy · management is currently junior to a viewer

### The question, and a correction to how it was reported
This was recorded as "the client's brief describes management as the senior seat, and the code
contradicts it". **I checked, and the brief says no such thing.** `docs/01` §21 is "Phase 1A
exclusions". §22 is "User types" and reads, in full:

> "Ops · accounts · drivers · airport team · delivery team · management · customers.
> Each requires a distinct role with distinct permissions."

That is a list of seven. It is not a seniority claim. So there is **no contradiction with a client
document** · there is an unexamined default, which is a smaller and easier problem.

### What is actually true
Makerkit orders roles by `hierarchy_level`, lower being more senior, and a seat may only act on
someone junior to it. The levels today:

| Level | Role | Origin |
|---|---|---|
| 11 | `lsp_account_manager` | platform |
| 12 | `lsp_owner` | platform |
| 13 | `lsp_operations_manager` | platform |
| 14 | `lsp_billing_specialist` | platform |
| 15 | `lsp_viewer` | platform |
| **16** | **`lsp_management`** | **ours, dom061** |
| **17** | **`lsp_accounts`** | **ours, dom061** |
| 25, 26, 27 | driver, airport, delivery | ours, dom061 |

The five domestic roles were **appended after the platform's existing block** rather than placed by
seniority. The consequence nobody chose: **`lsp_management` is junior to `lsp_viewer`.** A seat
called management cannot seat an operations person, a billing specialist, or a viewer.

### The options

| | What it means | Cost |
|---|---|---|
| **A · Renumber management above the platform LSP block** | Management becomes the senior domestic seat, able to seat operations and below | One migration. `hierarchy_level` is referenced by the platform's own `can_action_account_member`, so the blast radius needs measuring before it lands, not after |
| **B · Leave it** | Broekman's management seat cannot manage people | It will be found during UAT, by someone trying to do their job |
| **C · Ask Broekman who seats whom** | Their org chart decides | Correct, and slower. It is also a question they can answer in one sentence |

### Recommendation: **A, with the blast radius measured first**
The current ordering is an accident of insertion order, not a decision. Nobody argued for it and no
document supports it. Fixing an accident does not need a client conversation.

I would not simply renumber and re-run the tests, though. `hierarchy_level` is platform machinery
and wave 7 taught us that a green suite does not prove an ordering survived. The change is small;
the measurement before it is the work.

**What I need from you:** a yes, and whether management should sit above or below the platform's
own `lsp_owner` at 12. That one is genuinely yours · it is a question about how Broekman is run,
not about how the software works.

---

## What happens when you decide

| Decision | Work after your answer |
|---|---|
| D-1 four vs five | One migration if a category is added. Nothing if four stands |
| D-2 GST | One migration, an invoice-test update, and a correction to `docs/01` §13.1 |
| D-3 hierarchy | A measurement pass, then one migration |

None is large. All three are blocked on judgement rather than effort, which is why they have not
moved.
