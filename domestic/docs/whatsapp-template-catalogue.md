# WhatsApp template catalogue · Phase 1

**Version 0.4 (draft for Broekman and Sai) · 24 November 2026 · checked against `domestic/phase-1a` as merged into this branch on 16 November (`ea284f4`) · task TRZ-250, issue #253 (prepares TRZ-206, issue #254) · accountable: Monika**

**This file is internal.** Broekman receives only the extract `whatsapp-template-catalogue-broekman.md`, which holds
sections 2 and 3 of this catalogue without task IDs, issue numbers, build notes or names. Sections 1, 4 and 5 stay
inside SVaaN.

- **Requirements:** 1A-MOB-015, 1A-NOT-003, 1A-NOT-005
- **Client answers (20 October 2026):** OQ-064 (channel by event), OQ-065 (account ownership), OQ-067 (no SMS), OQ-070 (template governance, English only), OQ-083 (staff alerts); also OQ-017, OQ-048, OQ-068, OQ-137, OQ-143, OQ-144 and OQ-158
- **Brief:** BRIEF 3 · Two-way WhatsApp (team brief, 20 October 2026), including CR-37's six customer messages. Where the brief and the workbook differ, the workbook wins.
- **Code:** `WHATSAPP_CATALOGUE` in `domestic/packages/domain/src/whatsappTemplates.ts`. `whatsappTemplates.test.ts` fails if a template's name, category, language, recipient, trigger, status, Meta approval, body or placeholder rows here differ from the code, or if the table in section 2 lists them in another order. It does **not** compare a placeholder's "What it holds" text or the authentication settings line. It also fails if the Broekman extract differs from the code in a template's name, category, language, body or placeholder rows, or if the extract carries a task ID, an issue number or a code name.

Outside a conversation the recipient started, a business can send a WhatsApp message only as a
template Meta has approved. This catalogue is every template issue #253 asks Trizel to prepare for
Phase 1, ready for Broekman to settle and for Sai to submit under TRZ-206. Broekman owns the WhatsApp
Business account and the sending number and pays Meta; SVaaN works through delegated access (OQ-065).
Section 5 is the delegation request that asks for that access.

---

## 1 · What this catalogue is, and what it is not

- **Every template issue #253 asks for:** the OQ-064 channel table, the six customer messages of
  CR-37, the staff alerts of OQ-083 and the field sign-in code, sent by WhatsApp because there is no
  SMS (OQ-067). Section 4 lists the templates that may still be added.
- **Drafts.** Broekman's admins own template wording (OQ-070). Any change here is made in the code at
  the same time, or the test fails. English only.
- **Nothing has been submitted to Meta.** Submission is TRZ-206, on Broekman's account, once Broekman
  has settled the wording and the access in section 5 is in place. Every later change goes back to
  Meta for approval before use (OQ-070).
- **Only `pre_alert_summary` can be sent today.** It is the one template with a renderer and outbox
  routing. The others are drafts: the code cannot send them until their renderers and routing exist
  (TRZ-205, TRZ-210, TRZ-211, TRZ-190, TRZ-043), so writing them down changes nothing at run time.
- **Not here:** inbound messages are not templates. The booking format customers send (OQ-030) and
  the reply format vendors send (OQ-017) are in BRIEF 3. Several of these messages also go by email
  (OQ-064); the email text is not part of this catalogue.

## 2 · The templates at a glance

| # | Template | Category | Recipient | Status |
|---|---|---|---|---|
| 1 | `booking_received` | UTILITY | Customer booking contact | Draft |
| 2 | `booking_confirmed` | UTILITY | Customer booking contact | Draft |
| 3 | `pickup_request` | UTILITY | Transport vendor, on the number held on the vendor master | Draft |
| 4 | `vehicle_assigned` | UTILITY | Customer operations contact | Draft |
| 5 | `shipment_picked_up` | UTILITY | Customer operations contact, if the customer has opted in to this milestone | Draft |
| 6 | `truck_departed_for_airport` | UTILITY | Broekman airport team at the origin airport | Draft |
| 7 | `airport_pre_arrival` | UTILITY | Broekman airport team assigned to that airport | Draft |
| 8 | `pre_alert_summary` | UTILITY | Destination partner and each customer | Sendable today |
| 9 | `shipment_delivered` | UTILITY | Customer operations contact, if the customer has opted in to this milestone | Draft |
| 10 | `pod_available` | UTILITY | Customer operations contact, if the customer has opted in to this milestone | Draft |
| 11 | `invoice_raised` | UTILITY | Customer billing contact | Draft |
| 12 | `po_nearing_exhaustion` | UTILITY | Customer billing contact, with Broekman ops and finance copied | Draft |
| 13 | `rate_card_expiring` | UTILITY | Broekman ops and finance users | Draft |
| 14 | `vendor_tariff_expiring` | UTILITY | Broekman ops and finance users | Draft |
| 15 | `po_expiring` | UTILITY | Broekman ops and finance users | Draft |
| 16 | `urgent_field_alert` | UTILITY | Broekman ops and airport staff responsible for the job | Draft |
| 17 | `field_sign_in_code` | AUTHENTICATION | Broekman airport and ops staff signing in to the field app | Draft |

## 3 · The templates

In the order a shipment meets them. Each placeholder is filled in order: `{{1}}` first.

### `booking_received`

- Category: UTILITY
- Language: en
- Recipient: Customer booking contact (OQ-064, OQ-069)
- Trigger: A booking is recorded as Received, from WhatsApp, email or phone (BOOKING_CREATED; OQ-029, OQ-064)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
We have received your booking request {{1}}.

Shipper: {{2}}
Pieces: {{3}}
Ready time: {{4}}

Our operations team will review it and confirm shortly.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `booking_reference` | The booking reference the customer can quote, REQ- and eight characters (portal_booking_reference, migration 035). | REQ-1A2B3C4D |
| `{{2}}` | `shipper` | The party the goods are collected from, by its canonical name (OQ-135). | Sample Industries Pvt Ltd |
| `{{3}}` | `pieces` | Pieces stated on the booking, or a dash. | 8 |
| `{{4}}` | `ready_time` | When the cargo is ready for pickup, in IST with the zone named, or a dash. | 23 Aug 2026, 10:00 IST |

### `booking_confirmed`

- Category: UTILITY
- Language: en
- Recipient: Customer booking contact (OQ-064, OQ-069)
- Trigger: Ops accepts the booking and the LR is created (OQ-029; BOOKING_CONVERTED in today's build). CR-37 message 1 of 6
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Your booking {{1}} is confirmed.

LR number: {{2}}
Pickup window: {{3}}

We will tell you when a vehicle is assigned.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `booking_reference` | The booking reference from booking_received. | REQ-1A2B3C4D |
| `{{2}}` | `lr_number` | The LR created from the booking, in the client's convention (OQ-014, still open). | BLIS/MAA/26/000990 |
| `{{3}}` | `pickup_window` | The planned pickup time in IST with the zone named, or "to be confirmed". | 23 Aug 2026, 10:00 IST |

### `pickup_request`

- Category: UTILITY
- Language: en
- Recipient: Transport vendor, on the number held on the vendor master (OQ-017, OQ-064)
- Trigger: Ops assigns a vendor to a pickup (OQ-016, OQ-017; built under TRZ-210)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
New pickup request for job {{1}}.

Pickup from: {{2}}
Ready time: {{3}}
Pieces: {{4}}
Approximate weight: {{5}}
Take to: {{6}}

Reply with the job number, vehicle number, driver first name and driver phone, separated by spaces. Or fill them in here: {{7}}

Thank you.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `job_number` | The master-level job number vendors quote (OQ-018). Its format is not yet decided. | JOB-000123 |
| `{{2}}` | `pickup_address` | Shipper name and pickup address on one line. | Sample Industries, Plot 14, Ambattur Industrial Estate, Chennai 600058 |
| `{{3}}` | `ready_time` | When the cargo is ready, in IST with the zone named. | 23 Aug 2026, 10:00 IST |
| `{{4}}` | `pieces` | Pieces to collect, or a dash. | 8 |
| `{{5}}` | `approx_weight` | Declared weight with its unit, so the vendor can choose a vehicle, or a dash. | 152 kg |
| `{{6}}` | `drop_point` | Where the truck delivers: the origin cargo terminal or branch. | Chennai airport cargo terminal (MAA) |
| `{{7}}` | `vendor_link` | The vendor link page with the four reply fields the body asks for (OQ-017; Brief 4). The link stays in the body (section 4, point 3). | https://app.trizel.ai/v/7Hq2Lm |

### `vehicle_assigned`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact (issue #253, OQ-069, OQ-137)
- Trigger: The vendor reply fills the vehicle and driver on the job (OQ-017; VEHICLE_NUMBER_NOTIFICATION in today's build)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
A vehicle is assigned for LR {{1}}.

Vehicle number: {{2}}
Driver: {{3}}
Pickup window: {{4}}

We will update you when your shipment is picked up.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `lr_number` | The customer's LR. | BLIS/MAA/26/000990 |
| `{{2}}` | `vehicle_number` | The vehicle registration number from the vendor reply. | TN01AB1234 |
| `{{3}}` | `driver_first_name` | The driver's first name ONLY. The driver's phone number is internal and never sent to a customer (OQ-137, 1A-NOT-010). | Ravi |
| `{{4}}` | `pickup_window` | The planned pickup time in IST with the zone named, or a dash. | 23 Aug 2026, 10:00 IST |

### `shipment_picked_up`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact, if the customer has opted in to this milestone (OQ-031, OQ-064)
- Trigger: The driver completes the pickup (PICKUP_COMPLETED). CR-37 message 2 of 6
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Your shipment for LR {{1}} has been picked up.

Pieces: {{2}}
Picked up: {{3}}

We will keep you updated as it moves.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `lr_number` | The customer's LR. | BLIS/MAA/26/000990 |
| `{{2}}` | `pieces` | Pieces the driver counted at pickup, else the booked count, or a dash. | 8 |
| `{{3}}` | `picked_up_at` | Pickup time in IST with the zone named. | 23 Aug 2026, 10:40 IST |

### `truck_departed_for_airport`

- Category: UTILITY
- Language: en
- Recipient: Broekman airport team at the origin airport (OQ-083, 1A-MOB-015)
- Trigger: The vendor driver taps "Departed for airport" on the job link, or ops marks it on the desktop (TRUCK_DEPARTED; OQ-144)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Truck {{1}} has left for the airport with job {{2}}.

Pieces: {{3}}
Departed: {{4}}
Expected at the cargo terminal: {{5}}

Please be ready to receive it.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `vehicle_number` | The vehicle registration number. | TN01AB1234 |
| `{{2}}` | `job_number` | The master-level job number (OQ-018). | JOB-000123 |
| `{{3}}` | `pieces` | Pieces on the truck, or a dash. | 8 |
| `{{4}}` | `departed_at` | Departure time in IST with the zone named. | 23 Aug 2026, 13:15 IST |
| `{{5}}` | `expected_arrival` | Expected arrival at the cargo terminal in IST, or a dash. | 23 Aug 2026, 14:30 IST |

### `airport_pre_arrival`

- Category: UTILITY
- Language: en
- Recipient: Broekman airport team assigned to that airport (OQ-083, 1A-OPS-008)
- Trigger: Sent with the day's expected arrivals at that airport, so the receiving team is ready (1A-OPS-008); no event exists yet
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Expected at {{1}} today: {{2}} job(s), {{3}} pieces in total.

Next arrival: job {{4}}, expected {{5}}.

The full list is in your task list in the Trizel app.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `airport` | The cargo terminal, as city and airport code. | Chennai cargo terminal (MAA) |
| `{{2}}` | `job_count` | Jobs expected there today. | 4 |
| `{{3}}` | `total_pieces` | Pieces across those jobs, or a dash. | 37 |
| `{{4}}` | `next_job_number` | The job expected first. | JOB-000123 |
| `{{5}}` | `next_expected_at` | When it is expected, in IST with the zone named. | 23 Aug 2026, 14:30 IST |

### `pre_alert_summary`

- Category: UTILITY
- Language: en
- Recipient: Destination partner (master-level copy, every LR on the MAWB) and each customer's operations contact (customer-level copy, that customer's LRs only)
- Trigger: Ops sends the pre-alert after a preview; it is generated on MAWB entry (MAWB_ASSIGNED, PRE_ALERT_SENT; OQ-068, OQ-158). CR-37 counts it as the "MAWB assigned with pre-alert" customer message
- Status: sendable today (renderer and outbox routing exist)
- Meta approval: not submitted

Body:

```text
Pre-alert {{1}}: an air cargo shipment is booked as below.

Master air waybill (MAWB): {{2}}
Carrier and flight: {{3}}
Route: from {{4}} to {{5}}
Estimated departure: {{6}}
Estimated arrival: {{7}}

This pre-alert covers {{8}} lorry receipt(s). Pieces in total: {{9}}.
Please check the details and contact your Broekman operations team if anything is wrong.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `reference` | Pre-alert document reference, PA/yy/nnnnnn (template A.1). | PA/26/000001 |
| `{{2}}` | `mawb_number` | Master air waybill number (A.1). | 098-44556677 |
| `{{3}}` | `carrier_flight` | Carrier and flight number joined by a middle dot, or a dash when neither is known (A.2). | Air India · AI-717 |
| `{{4}}` | `origin` | Origin as city and airport code, or a dash (A.2). | Chennai (MAA) |
| `{{5}}` | `destination` | Destination as city and airport code, or a dash (A.2). | Mumbai (BOM) |
| `{{6}}` | `etd` | Estimated time of departure in IST with the zone named, or a dash (A.2). | 22 Aug 2026, 17:30 IST |
| `{{7}}` | `eta` | Estimated time of arrival in IST with the zone named, or a dash (A.2). | 22 Aug 2026, 20:30 IST |
| `{{8}}` | `lr_count` | How many LRs this recipient's copy covers: the customer's own, or every LR for the destination agent (A.3). | 3 |
| `{{9}}` | `pieces` | Total pieces across those LRs, or a dash when none of them records a piece count (A.3). | 24 |

### `shipment_delivered`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact, if the customer has opted in to this milestone (OQ-031, OQ-064)
- Trigger: Ops marks the shipment Delivered (DELIVERY_COMPLETED; OQ-025). CR-37 message 4 of 6
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Your shipment for LR {{1}} has been delivered.

Delivered: {{2}}
Received by: {{3}}

The proof of delivery will follow.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `lr_number` | The customer's LR. | BLIS/MAA/26/000990 |
| `{{2}}` | `delivered_at` | Delivery time in IST with the zone named. | 24 Aug 2026, 11:05 IST |
| `{{3}}` | `received_by` | The recipient name the driver captured, or a dash. Consignee details go only to the customer that owns the LR (1A-PRT-009). | S. Kumar |

### `pod_available`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact, if the customer has opted in to this milestone (OQ-031, OQ-064)
- Trigger: The POD photo is captured (POD_CAPTURED). CR-37 message 5 of 6
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
The proof of delivery for LR {{1}} is now available.

Delivered: {{2}}
View or download it here: {{3}}

Contact your Broekman operations team if anything is missing.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `lr_number` | The customer's LR. | BLIS/MAA/26/000990 |
| `{{2}}` | `delivered_at` | Delivery time in IST with the zone named. | 24 Aug 2026, 11:05 IST |
| `{{3}}` | `pod_link` | Link to the POD in the minimum portal (OQ-002). The link stays in the body (section 4, point 3). | https://app.trizel.ai/s/AbC123 |

### `invoice_raised`

- Category: UTILITY
- Language: en
- Recipient: Customer billing contact (OQ-064, OQ-069)
- Trigger: Finance finalises the invoice and its IRN is obtained (INVOICE_ISSUED; OQ-055). CR-37 message 6 of 6
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Tax invoice {{1}} has been issued.

Invoice date: {{2}}
Amount: {{3}}
Due date: {{4}}
View or download it here: {{5}}

The invoice PDF has also been sent by email.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `invoice_number` | The invoice number in the Trizel series (1A-FIN-003: at most 16 characters; the prefix is for Broekman Finance to confirm). | TZMAA/2627/00001 |
| `{{2}}` | `invoice_date` | Invoice date. | 25 Aug 2026 |
| `{{3}}` | `amount` | Grand total in INR with Indian digit grouping. | INR 1,18,000.00 |
| `{{4}}` | `due_date` | Invoice date plus the customer's payment term (1A-FIN-039). | 24 Sep 2026 |
| `{{5}}` | `invoice_link` | Link to the invoice in the minimum portal (OQ-002, OQ-071). The link stays in the body (section 4, point 3). | https://app.trizel.ai/i/XyZ789 |

### `po_nearing_exhaustion`

- Category: UTILITY
- Language: en
- Recipient: Customer billing contact, with Broekman ops and finance copied (OQ-048, OQ-064)
- Trigger: A purchase order crosses its alert threshold, 80% by default and configurable per PO (SPEND_THRESHOLD_REACHED; OQ-048, OQ-049)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Purchase order {{1}} has reached {{2}} of its authorised value.

Authorised value: {{3}}
Remaining balance: {{4}}

Invoices cannot be raised against this purchase order once it is exhausted.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `po_number` | The customer's purchase order number. | 4500012345 |
| `{{2}}` | `used_percent` | How much of the authorised value is used. | 80% |
| `{{3}}` | `authorised_value` | The PO's authorised value in INR with Indian digit grouping. | INR 10,00,000.00 |
| `{{4}}` | `remaining_balance` | What remains in INR with Indian digit grouping. | INR 2,00,000.00 |

### `rate_card_expiring`

- Category: UTILITY
- Language: en
- Recipient: Broekman ops and finance users (OQ-143). OQ-064 lists in-app and email for internal alerts; WhatsApp is the extra channel this draft prepares
- Trigger: A customer rate card is 30, 15 or 7 days from expiry, lead times configurable (OQ-143)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Rate card {{1}} for {{2}} expires in {{3}} days, on {{4}}.

Please load or approve the renewed rates before then, or new bookings will need manual rating.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `rate_card_name` | The rate card's name. | Air domestic 2026-27 |
| `{{2}}` | `customer_name` | The customer it belongs to, by canonical name. | Sample Industries Pvt Ltd |
| `{{3}}` | `days_left` | Days until it expires. | 30 |
| `{{4}}` | `expiry_date` | The last day it is valid. | 30 Sep 2026 |

### `vendor_tariff_expiring`

- Category: UTILITY
- Language: en
- Recipient: Broekman ops and finance users (OQ-143). OQ-064 lists in-app and email for internal alerts; WhatsApp is the extra channel this draft prepares
- Trigger: A vendor tariff is 30, 15 or 7 days from expiry, lead times configurable (OQ-143)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Vendor tariff {{1}} for {{2}} expires in {{3}} days, on {{4}}.

Please load the renewed tariff before then, so that costs and accruals stay correct.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `tariff_name` | The tariff's name. | MAA pickup 2026-27 |
| `{{2}}` | `vendor_name` | The vendor it belongs to. | Chennai Road Carriers |
| `{{3}}` | `days_left` | Days until it expires. | 15 |
| `{{4}}` | `expiry_date` | The last day it is valid. | 15 Sep 2026 |

### `po_expiring`

- Category: UTILITY
- Language: en
- Recipient: Broekman ops and finance users (OQ-143). OQ-064 lists in-app and email for internal alerts; WhatsApp is the extra channel this draft prepares
- Trigger: A customer PO is 30, 15 or 7 days from its expiry date, lead times configurable (OQ-143)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Purchase order {{1}} for {{2}} expires in {{3}} days, on {{4}}.

Remaining balance: {{5}}

Please ask the customer for a new purchase order before then.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `po_number` | The customer's purchase order number. | 4500012345 |
| `{{2}}` | `customer_name` | The customer, by canonical name. | Sample Industries Pvt Ltd |
| `{{3}}` | `days_left` | Days until it expires. | 7 |
| `{{4}}` | `expiry_date` | The PO's expiry date. | 31 Aug 2026 |
| `{{5}}` | `remaining_balance` | What remains in INR with Indian digit grouping. | INR 2,00,000.00 |

### `urgent_field_alert`

- Category: UTILITY
- Language: en
- Recipient: Broekman ops and airport staff responsible for the job (OQ-083)
- Trigger: An urgent field item is raised, for example a failed delivery or damaged cargo (OQ-034, OQ-083); no event exists yet
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted

Body:

```text
Urgent: {{1}} on job {{2}}.

Details: {{3}}
Raised by {{4}} at {{5}}.

Please act on it now and update the job in Trizel.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `issue` | What happened, in a few words. | Delivery failed |
| `{{2}}` | `job_number` | The master-level job number (OQ-018). | JOB-000123 |
| `{{3}}` | `details` | The reason or remark recorded with it. | Consignee premises closed |
| `{{4}}` | `raised_by` | Who raised it: a person, or the vendor link. | Ops desk |
| `{{5}}` | `raised_at` | When, in IST with the zone named. | 24 Aug 2026, 09:20 IST |

### `field_sign_in_code`

- Category: AUTHENTICATION
- Language: en
- Recipient: Broekman airport and ops staff signing in to the field app (1A-IAM-002, OQ-067)
- Trigger: A staff member asks for a sign-in code on the field app (TRZ-043)
- Status: draft; not sendable until its renderer and routing exist
- Meta approval: not submitted
- Authentication settings: the code expires after 5 minutes; Meta's security recommendation is added; button: copy code. Meta writes the text; the body below is what it renders, and Meta adds the footer "This code expires in 5 minutes."

Body:

```text
{{1}} is your verification code. For your security, do not share this code.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `code` | The one-time sign-in code. | 482913 |

## 4 · Open points for Broekman and Sai

1. **Wording.** Every body is a draft for Broekman's admins to settle before submission (OQ-070).
   **Settle `pre_alert_summary` first:** it is the one template sendable today, and the one most at risk
   of rejection, because Meta rejects a body that is mostly placeholders. It was reworded on review to
   about five fixed words per placeholder (it had under two); its nine placeholders and their order are
   unchanged, so the renderer is unaffected. `po_nearing_exhaustion` no longer asks the customer to
   "arrange a new purchase order", wording that could get it recategorised as MARKETING.
2. **Reference formats.** The job number format (OQ-018) and the LR number convention (OQ-014) are not
   decided; the examples are placeholders and change once they are. The vendor reply format in
   `pickup_request` is agreed with two or three key vendors before build (OQ-017).
3. **Links in the body.** `pickup_request`, `pod_available` and `invoice_raised` carry a link in the
   body, and it stays there: Meta accepts a plain https link to the full `app.trizel.ai` address in a
   UTILITY body (no link shortener). There is no URL-button fallback, because moving the link to a
   button would change the body Broekman approves and need a second approval round. Decided on review
   of #417.
4. **Channel for the expiry alerts.** OQ-064 sends internal alerts in-app and by email. Issue #253
   asks for the rate, tariff and PO expiry alerts in this catalogue, so they are drafted for WhatsApp
   as well. If Broekman wants email only, these three need not be submitted.
5. **Milestones beyond CR-37's six.** CR-37 fixes the customer *milestone* messages at six. The other
   customer messages here (`booking_received`, `vehicle_assigned`, `po_nearing_exhaustion`) come from
   OQ-064 and issue #253, not from CR-37. OQ-031 also lets customers opt in to Cargo 2000 milestones
   by WhatsApp; if Broekman wants another milestone sent (for example departed or arrived), it needs a
   template of its own.
6. **Revised pre-alert.** OQ-158 marks a pre-alert sent again after a change as REVISED.
   `pre_alert_summary` has no such word today: either a `pre_alert_revised` template is added, or the
   reference carries the mark. To decide with TRZ-190.
7. **The driver's job link.** BRIEF 4 confirms the vendor driver opens the pickup from a WhatsApp link
   (1A-IAM-012, 1A-MOB-025), so a template that sends that link to the driver's phone will be needed.
   It is not in issue #253's list, and BRIEF 4 leaves the link design open (one link per pickup, the
   token's lifetime, what happens on reassignment). It is drafted with TRZ-229 and TRZ-210 once ops
   confirm that design.
8. **Sign-in code life.** Five minutes is the demonstration sign-in's; TRZ-043 confirms the real one.
9. **Vehicle assigned.** This template carries the driver's first name only (OQ-137). The email and
   in-app vehicle message in `notificationRender.ts` put the driver's phone in front of the customer
   until issue #450 was fixed; it now uses the same first-name helper and prints no phone. The vehicle event's payload carries the driver's full name (`driver_name`) and no
   first-name field, so the renderer written for this template must fill `{{3}}` with
   `driverFirstNameVariable(payload.driver_name)` from `whatsappTemplates.ts`, which keeps the first
   word only; a test fails if that helper ever returns the full name.
10. **SVaaN's own Meta set-up (an SVaaN action, not a request to Broekman).** For SVaaN's app to manage
    and send on an account another business owns, Meta normally requires the app to have advanced
    access to the WhatsApp management and messaging permissions, which means Meta's app review and
    SVaaN's own business verification, and in practice onboarding as a tech provider or through
    Embedded Signup. It is on the path to TRZ-206 whatever Broekman grants; confirm SVaaN's status early.
11. **Making a draft sendable.** The outbox chooses a template by notification kind, and one kind covers
    several events, so the steps in `whatsappTemplates.ts` (and a test) allow one sendable template per
    kind until the outbox chooses by event. Templates with no kind, and the sign-in code, need their
    own send path.

## 5 · Delegation request · for Sai to send to Broekman

Sai sends this (CR-39). Before sending:

- Attach **only** `whatsapp-template-catalogue-broekman.md` (the extract), never this file.
- Meta's screen and permission names change between versions of Business Settings, so check them on the live
  screen.
- Fill in the two SVaaN administrators by role, and confirm the token lifetime, in point 6.

> **Subject:** WhatsApp for Trizel: the access SVaaN needs on Broekman's WhatsApp Business account
>
> To set up WhatsApp for Trizel on Broekman's own account, SVaaN needs the following from
> Broekman. Nothing will be submitted to Meta, and no message sent to a customer, until Broekman has
> approved the template wording in the attached document, "WhatsApp templates for Broekman's approval".
>
> 1. **Ownership in writing.** Confirmation that Broekman owns the WhatsApp Business account and the
>    sending number and pays Meta's charges, with the Meta business portfolio ID and the WhatsApp
>    Business account ID.
> 2. **Business verification.** Broekman's Meta business portfolio verified, using the company
>    documents Meta asks for.
> 3. **The sending number.** One central number for Phase 1, with its display name. Please tell us
>    whether that number is in use today on the WhatsApp Business app, on ordinary WhatsApp, or on
>    neither. A number on ordinary WhatsApp has to move off it; a WhatsApp Business app number may be
>    able to stay on the app as well, which we will confirm with Meta before anything is changed.
> 4. **Partner access for SVaaN.** SVaaN's business portfolio added as a partner on the WhatsApp
>    Business account, with permission to manage message templates and the phone number, and to send
>    messages and receive their delivery receipts and replies (messaging), so that Broekman grants
>    access once. SVaaN does not ask for full control of the account: registering the number and the
>    webhooks is done with the partner access above, or by Broekman with SVaaN on a call.
> 5. **Connection for Trizel.** SVaaN's Meta app connected to the account, so Trizel can send through
>    the Cloud API and receive delivery receipts and inbound messages by webhook. Sending uses a
>    system-user access token that carries only two permissions: `whatsapp_business_messaging`, to
>    send messages, and `whatsapp_business_management`, to manage the templates and the phone number.
> 6. **How that access token is created, held and ended.**
>    - **Who creates it.** The system user is created in **SVaaN's** business portfolio, and Broekman
>      assigns the WhatsApp Business account to it through the partner access in point 4. SVaaN then
>      generates the token itself, so no token passes from Broekman to SVaaN. If Broekman would rather
>      the system user sat in its own portfolio, the token is handed over once, through a one-time
>      secret link agreed in advance. It is never sent by email, chat or ticket.
>    - **Where it is kept.** Today, in the secret settings of Trizel's production hosting, as an
>      encrypted setting that the sending service reads when it runs. It is never kept in source code,
>      in a document or in a message. If SVaaN later moves it to dedicated encrypted storage, Broekman
>      is told before the change who will be able to read it there.
>    - **Who can read it.** Only the people who can read the production hosting's secret settings,
>      which are [role 1] and [role 2]. No one at Broekman needs it to use Trizel.
>    - **Expiry and rotation.** It is created with an expiry of [60 days] and replaced before it
>      expires; the old token is revoked as soon as the new one works. It is also replaced at once if
>      it may have been exposed, or when one of the two administrators leaves.
>    - **Revocation.** Who can end the token depends on where the system user sits:
>      - **In SVaaN's portfolio** (the usual setup above): SVaaN can revoke the token in its Business
>        Settings at any time, and Broekman can stop all sending at any time by removing SVaaN's
>        partner access to the account, which ends the token's access too.
>      - **In Broekman's portfolio** (the alternative): SVaaN cannot revoke the token, and removing
>        SVaaN's partner access does not end it. Broekman ends it in its own Business Settings, by
>        revoking the token or by removing that system user's access to the WhatsApp Business account.
> 7. **Billing.** A payment method on the WhatsApp Business account in Broekman's name, since Meta
>    bills Broekman directly.
>
> Separately, for the two-way flow: real booking message samples, two or three approved
> pre-alert examples, the consent and opt-out wording, and two or three vendors to agree the reply
> format with.

---

Version history:
- 0.1, 2 November 2026, drafted for Broekman and Sai (TRZ-250).
- 0.2, 16 November 2026, after Sai's review on #417:
  - Broekman receives a separate extract with sections 2 and 3 only;
  - section 5 says how the access token is created, held, rotated and revoked, and drops the "full control" option;
  - the test also compares the Trigger, Status and Meta approval lines, and checks the extract;
  - the driver's first name has its own helper.
- 0.3, 19 November 2026, after Vishnu's code-owner review on #417:
  - section 5, point 6 says where the token is kept today and who can read it, without promising more than the current design does;
  - section 5, point 4 asks for messaging access as well, so Broekman grants access once;
  - `pre_alert_summary` is reworded to about five fixed words per placeholder and is named as the template to settle first (section 4, point 1);
  - links stay in the body, with no URL-button fallback (section 4, point 3);
  - `po_nearing_exhaustion` no longer asks the customer to arrange a new purchase order;
  - the extract drops internal wording ("canonical name", "minimum portal", "vendor master", "Trizel series"), says "four reply fields", and no longer says internal alerts already go in-app and by email;
  - the tests also compare the at-a-glance categories, pin the sign-in code life to the code, and scan the email for internal references.
- 0.4, 24 November 2026, after Vishnu's re-review on #417:
  - section 5, point 6 no longer says the limits still apply after a move to dedicated encrypted storage; Broekman is told who will be able to read the token there before the change;
  - `pre_alert_summary` asks the recipient to contact their Broekman operations team, not to reply, because nothing reads inbound WhatsApp messages yet;
  - `pre_alert_summary` gives the piece count as "Pieces in total: {{9}}", so a missing count (a dash) still reads well;
  - the catalogue header and the extract's date carry the new version.
