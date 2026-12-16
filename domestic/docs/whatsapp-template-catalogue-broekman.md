# WhatsApp templates for Broekman's approval · Phase 1

**Version 0.2 (draft for approval) · 24 November 2026**

These are the WhatsApp message templates Trizel will send from Broekman's own WhatsApp Business account.
Please review the wording of each one. Nothing has been submitted to Meta: only the wording Broekman
approves is submitted, and any later change goes back to Meta for approval before it is used.
All templates are in English.

Outside a conversation the recipient started, a business can send a WhatsApp message only as a
template Meta has approved. Each placeholder, `{{1}}`, `{{2}}` and so on, is filled with the value
described in the table below the template; the example column shows a typical value.

---

## 1 · The templates at a glance

| # | Template | Category | Recipient |
|---|---|---|---|
| 1 | `booking_received` | UTILITY | Customer booking contact |
| 2 | `booking_confirmed` | UTILITY | Customer booking contact |
| 3 | `pickup_request` | UTILITY | Transport vendor, on the number Broekman holds for that vendor |
| 4 | `vehicle_assigned` | UTILITY | Customer operations contact |
| 5 | `shipment_picked_up` | UTILITY | Customer operations contact, if the customer has opted in to this milestone |
| 6 | `truck_departed_for_airport` | UTILITY | Broekman airport team at the origin airport |
| 7 | `airport_pre_arrival` | UTILITY | Broekman airport team assigned to that airport |
| 8 | `pre_alert_summary` | UTILITY | Destination partner and each customer |
| 9 | `shipment_delivered` | UTILITY | Customer operations contact, if the customer has opted in to this milestone |
| 10 | `pod_available` | UTILITY | Customer operations contact, if the customer has opted in to this milestone |
| 11 | `invoice_raised` | UTILITY | Customer billing contact |
| 12 | `po_nearing_exhaustion` | UTILITY | Customer billing contact, with Broekman ops and finance copied |
| 13 | `rate_card_expiring` | UTILITY | Broekman ops and finance users |
| 14 | `vendor_tariff_expiring` | UTILITY | Broekman ops and finance users |
| 15 | `po_expiring` | UTILITY | Broekman ops and finance users |
| 16 | `urgent_field_alert` | UTILITY | Broekman ops and airport staff responsible for the job |
| 17 | `field_sign_in_code` | AUTHENTICATION | Broekman airport and ops staff signing in to the field app |

## 2 · The templates

In the order a shipment meets them. Each placeholder is filled in order: `{{1}}` first.

### `booking_received`

- Category: UTILITY
- Language: en
- Recipient: Customer booking contact
- Trigger: A booking is recorded as Received, from WhatsApp, email or phone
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
| `{{1}}` | `booking_reference` | The booking reference the customer can quote, REQ- and eight characters. | REQ-1A2B3C4D |
| `{{2}}` | `shipper` | The party the goods are collected from, by its registered name. | Sample Industries Pvt Ltd |
| `{{3}}` | `pieces` | Pieces stated on the booking, or a dash. | 8 |
| `{{4}}` | `ready_time` | When the cargo is ready for pickup, in IST with the zone named, or a dash. | 23 Aug 2026, 10:00 IST |

### `booking_confirmed`

- Category: UTILITY
- Language: en
- Recipient: Customer booking contact
- Trigger: Ops accepts the booking and the LR is created. Customer milestone message 1 of 6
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
| `{{2}}` | `lr_number` | The LR created from the booking, in Broekman's convention, which is still to be agreed. | BLIS/MAA/26/000990 |
| `{{3}}` | `pickup_window` | The planned pickup time in IST with the zone named, or "to be confirmed". | 23 Aug 2026, 10:00 IST |

### `pickup_request`

- Category: UTILITY
- Language: en
- Recipient: Transport vendor, on the number Broekman holds for that vendor
- Trigger: Ops assigns a vendor to a pickup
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
| `{{1}}` | `job_number` | The master-level job number vendors quote. Its format is not yet decided. | JOB-000123 |
| `{{2}}` | `pickup_address` | Shipper name and pickup address on one line. | Sample Industries, Plot 14, Ambattur Industrial Estate, Chennai 600058 |
| `{{3}}` | `ready_time` | When the cargo is ready, in IST with the zone named. | 23 Aug 2026, 10:00 IST |
| `{{4}}` | `pieces` | Pieces to collect, or a dash. | 8 |
| `{{5}}` | `approx_weight` | Declared weight with its unit, so the vendor can choose a vehicle, or a dash. | 152 kg |
| `{{6}}` | `drop_point` | Where the truck delivers: the origin cargo terminal or branch. | Chennai airport cargo terminal (MAA) |
| `{{7}}` | `vendor_link` | The vendor link page where the vendor fills in the four items the message asks for. | https://app.trizel.ai/v/7Hq2Lm |

### `vehicle_assigned`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact
- Trigger: The vendor reply fills the vehicle and driver on the job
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
| `{{3}}` | `driver_first_name` | The driver's first name ONLY. The driver's phone number is internal and never sent to a customer. | Ravi |
| `{{4}}` | `pickup_window` | The planned pickup time in IST with the zone named, or a dash. | 23 Aug 2026, 10:00 IST |

### `shipment_picked_up`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact, if the customer has opted in to this milestone
- Trigger: The driver completes the pickup. Customer milestone message 2 of 6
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
- Recipient: Broekman airport team at the origin airport
- Trigger: The vendor driver taps "Departed for airport" on the job link, or ops marks it on the desktop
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
| `{{2}}` | `job_number` | The master-level job number. | JOB-000123 |
| `{{3}}` | `pieces` | Pieces on the truck, or a dash. | 8 |
| `{{4}}` | `departed_at` | Departure time in IST with the zone named. | 23 Aug 2026, 13:15 IST |
| `{{5}}` | `expected_arrival` | Expected arrival at the cargo terminal in IST, or a dash. | 23 Aug 2026, 14:30 IST |

### `airport_pre_arrival`

- Category: UTILITY
- Language: en
- Recipient: Broekman airport team assigned to that airport
- Trigger: Sent with the day's expected arrivals at that airport, so the receiving team is ready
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
- Trigger: Ops sends the pre-alert after a preview; it is generated on MAWB entry. Customer milestone message 3 of 6, "MAWB assigned with pre-alert"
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
| `{{1}}` | `reference` | Pre-alert document reference, PA/yy/nnnnnn. | PA/26/000001 |
| `{{2}}` | `mawb_number` | Master air waybill number. | 098-44556677 |
| `{{3}}` | `carrier_flight` | Carrier and flight number joined by a middle dot, or a dash when neither is known. | Air India · AI-717 |
| `{{4}}` | `origin` | Origin as city and airport code, or a dash. | Chennai (MAA) |
| `{{5}}` | `destination` | Destination as city and airport code, or a dash. | Mumbai (BOM) |
| `{{6}}` | `etd` | Estimated time of departure in IST with the zone named, or a dash. | 22 Aug 2026, 17:30 IST |
| `{{7}}` | `eta` | Estimated time of arrival in IST with the zone named, or a dash. | 22 Aug 2026, 20:30 IST |
| `{{8}}` | `lr_count` | How many LRs this recipient's copy covers: the customer's own, or every LR for the destination agent. | 3 |
| `{{9}}` | `pieces` | Total pieces across those LRs, or a dash when none of them records a piece count. | 24 |

### `shipment_delivered`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact, if the customer has opted in to this milestone
- Trigger: Ops marks the shipment Delivered. Customer milestone message 4 of 6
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
| `{{3}}` | `received_by` | The recipient name the driver captured, or a dash. Consignee details go only to the customer that owns the LR. | S. Kumar |

### `pod_available`

- Category: UTILITY
- Language: en
- Recipient: Customer operations contact, if the customer has opted in to this milestone
- Trigger: The POD photo is captured. Customer milestone message 5 of 6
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
| `{{3}}` | `pod_link` | Link to the proof of delivery in Trizel's customer portal. | https://app.trizel.ai/s/AbC123 |

### `invoice_raised`

- Category: UTILITY
- Language: en
- Recipient: Customer billing contact
- Trigger: Finance finalises the invoice and its IRN is obtained. Customer milestone message 6 of 6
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
| `{{1}}` | `invoice_number` | The invoice number (at most 16 characters; the prefix is for Broekman Finance to confirm). | TZMAA/2627/00001 |
| `{{2}}` | `invoice_date` | Invoice date. | 25 Aug 2026 |
| `{{3}}` | `amount` | Grand total in INR with Indian digit grouping. | INR 1,18,000.00 |
| `{{4}}` | `due_date` | Invoice date plus the customer's payment term. | 24 Sep 2026 |
| `{{5}}` | `invoice_link` | Link to the invoice in Trizel's customer portal. | https://app.trizel.ai/i/XyZ789 |

### `po_nearing_exhaustion`

- Category: UTILITY
- Language: en
- Recipient: Customer billing contact, with Broekman ops and finance copied
- Trigger: A purchase order crosses its alert threshold, 80% by default and configurable per PO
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
- Recipient: Broekman ops and finance users. Broekman has decided that internal alerts go in-app and by email; WhatsApp is the extra channel this draft prepares
- Trigger: A customer rate card is 30, 15 or 7 days from expiry, lead times configurable
- Meta approval: not submitted

Body:

```text
Rate card {{1}} for {{2}} expires in {{3}} days, on {{4}}.

Please load or approve the renewed rates before then, or new bookings will need manual rating.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `rate_card_name` | The rate card's name. | Air domestic 2026-27 |
| `{{2}}` | `customer_name` | The customer it belongs to, by its registered name. | Sample Industries Pvt Ltd |
| `{{3}}` | `days_left` | Days until it expires. | 30 |
| `{{4}}` | `expiry_date` | The last day it is valid. | 30 Sep 2026 |

### `vendor_tariff_expiring`

- Category: UTILITY
- Language: en
- Recipient: Broekman ops and finance users. Broekman has decided that internal alerts go in-app and by email; WhatsApp is the extra channel this draft prepares
- Trigger: A vendor tariff is 30, 15 or 7 days from expiry, lead times configurable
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
- Recipient: Broekman ops and finance users. Broekman has decided that internal alerts go in-app and by email; WhatsApp is the extra channel this draft prepares
- Trigger: A customer PO is 30, 15 or 7 days from its expiry date, lead times configurable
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
| `{{2}}` | `customer_name` | The customer, by its registered name. | Sample Industries Pvt Ltd |
| `{{3}}` | `days_left` | Days until it expires. | 7 |
| `{{4}}` | `expiry_date` | The PO's expiry date. | 31 Aug 2026 |
| `{{5}}` | `remaining_balance` | What remains in INR with Indian digit grouping. | INR 2,00,000.00 |

### `urgent_field_alert`

- Category: UTILITY
- Language: en
- Recipient: Broekman ops and airport staff responsible for the job
- Trigger: An urgent field item is raised, for example a failed delivery or damaged cargo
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
| `{{2}}` | `job_number` | The master-level job number. | JOB-000123 |
| `{{3}}` | `details` | The reason or remark recorded with it. | Consignee premises closed |
| `{{4}}` | `raised_by` | Who raised it: a person, or the vendor link. | Ops desk |
| `{{5}}` | `raised_at` | When, in IST with the zone named. | 24 Aug 2026, 09:20 IST |

### `field_sign_in_code`

- Category: AUTHENTICATION
- Language: en
- Recipient: Broekman airport and ops staff signing in to the field app
- Trigger: A staff member asks for a sign-in code on the field app
- Meta approval: not submitted
- Authentication settings: the code expires after 5 minutes; Meta's security recommendation is added; button: copy code. Meta writes the text; the body below is what it renders, and Meta adds the footer "This code expires in 5 minutes."

Body:

```text
{{1}} is your verification code. For your security, do not share this code.
```

| Placeholder | Key | What it holds | Example |
|---|---|---|---|
| `{{1}}` | `code` | The one-time sign-in code. | 482913 |
