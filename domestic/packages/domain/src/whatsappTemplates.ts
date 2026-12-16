/**
 * The WhatsApp template catalogue: every message this system will ask Meta to approve, in one file.
 *
 * WHY A CATALOGUE AND NOT STRINGS. A business-initiated WhatsApp message cannot be free text. It has
 * to be a template Meta has approved: a name, a language code, and the values for the placeholders in
 * the approved text, in order. Free text is only allowed inside the 24 hour customer-service window
 * that opens when the RECIPIENT writes to us first, and none of our events happen inside one (error
 * 131047 is what the Cloud API answers when that is forgotten). So the unit this build sends is not a
 * body of text. It is `{ templateName, languageCode, variables[] }`, and the words a person reads are
 * whatever Meta renders from the approved template.
 *
 * That makes the template text a contract with Meta, and a contract belongs somewhere you can read it
 * whole. Reading this file answers "what do we have to submit for approval?" without reading a
 * renderer. Each entry carries the exact body to submit (placeholders `{{1}}` to `{{n}}`), a sample
 * value for every placeholder (Meta requires samples at submission), and what each placeholder holds.
 *
 * NOTHING HERE HAS BEEN SUBMITTED. Approval is a commercial and operational dependency outside this
 * build: a WhatsApp Business Account per tenant (templates belong to the account that owns them, so
 * Lovisa and Broekman each submit their own copy), then Meta's review of each template. `approval`
 * records what we believe; it is data, not a switch, and a test pins that no entry claims
 * `approved` before the send path that would depend on it exists.
 *
 * WHAT MEETS META'S REVIEW IS CHECKED, NOT HOPED. whatsappTemplates.test.ts enforces the rules Meta
 * publishes for body text: positional placeholders numbered 1 to n with no gaps, a body that neither
 * starts nor ends with a placeholder (Meta rejects a "dangling" parameter), at most 1024 characters,
 * and a sample for every placeholder. The one rule it cannot enforce is the ratio of placeholders to
 * words, which Meta applies without publishing a number: if the pre-alert is bounced for it, drop
 * `pieces` first.
 *
 * TWO LISTS, ON PURPOSE (TRZ-250). `WHATSAPP_CATALOGUE` is every template issue #253 asks Meta to
 * approve: the OQ-064 channel table, the six customer messages of CR-37, the staff alerts of OQ-083
 * and the field sign-in code (no SMS, OQ-067). More may follow (a revised pre-alert, the driver's job
 * link); the catalogue document lists them as open points. `WHATSAPP_TEMPLATES` is the part of it the system can
 * SEND today, the entries marked `sendable`. The outbox and the adapter read only the second list, so
 * drafting a template can never switch on a send that has no renderer behind it. The catalogue is
 * also written out for people in domestic/docs/whatsapp-template-catalogue.md, and a test fails if a
 * name, category, language, recipient, body or placeholder row there differs from this file.
 *
 * TO MAKE A DRAFT SENDABLE: write its renderer in notificationRender.ts that returns
 * `WhatsAppRendered`, route it in outboxProcessor.ts, then set `sendable: true`. Three traps:
 *   - The outbox finds a template by KIND (`whatsAppTemplateFor`), and one kind covers several events:
 *     every milestone event is `milestone`, and both spend events are `spend_alert`. So only one
 *     template per (kind, language) may be sendable (a test enforces it); before a second milestone
 *     template goes live, the outbox must choose its template by event or by name instead.
 *   - A template with `kind: null` has no route through the outbox at all; it needs its own send path.
 *   - An AUTHENTICATION template needs a button parameter carrying the code, which the adapter does not
 *     build yet (it sends a body component only), so a test keeps those unsendable.
 * Until a kind has a sendable template, a WhatsApp configuration for it records a visible `skipped`
 * dispatch that says so, rather than sending nothing in silence.
 */

/** The kinds a dispatch can have. Mirrors the check constraint on notification_dispatches.kind (migration 021). */
export type NotificationKind = 'pre_alert' | 'milestone' | 'vehicle_assignment' | 'spend_alert' | 'invoice_notice';

/** Meta's three template categories. Category decides pricing and what a template may say. */
export type WhatsAppTemplateCategory = 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';

/** Where a template stands with Meta. We record it; Meta decides it. */
export type WhatsAppApproval = 'not_submitted' | 'pending' | 'approved' | 'rejected';

export interface WhatsAppTemplateVariable {
  /** Our stable name for the slot. Meta only sees the position. */
  readonly key: string;
  /** What goes in it, for the Meta reviewer and for whoever translates the template. */
  readonly description: string;
  /** The sample value submitted with the template. Meta rejects a template with placeholders and no samples. */
  readonly example: string;
}

export interface WhatsAppTemplateDefinition {
  /** Meta's rule: lowercase letters, digits and underscores, at most 512 characters. */
  readonly name: string;
  /** Meta language code. A translation is another entry with the same name and its own code. */
  readonly languageCode: string;
  readonly category: WhatsAppTemplateCategory;
  /**
   * Which of our notification kinds this template carries, or null when the event behind it is not
   * routed through the outbox as a notification kind (the booking messages, the vendor request, the
   * staff alerts, the sign-in code).
   */
  readonly kind: NotificationKind | null;
  readonly approval: WhatsAppApproval;
  /** Who receives it, in the words of the OQ-064 channel table. */
  readonly recipient: string;
  /** What makes it go out: the business event, and the client answer that decided it. */
  readonly trigger: string;
  /**
   * True only when a renderer and outbox routing exist for it, so the system can actually send it.
   * A drafted template is false: it is in the catalogue to be approved, and nothing can send it.
   */
  readonly sendable: boolean;
  /**
   * The text to submit. `{{1}}` is variables[0], `{{2}}` is variables[1], and so on. For an
   * AUTHENTICATION template Meta writes the text itself, and this is what Meta will render.
   */
  readonly body: string;
  readonly variables: readonly WhatsAppTemplateVariable[];
  /** AUTHENTICATION templates only: the settings Meta takes in place of a body. */
  readonly authentication?: {
    readonly codeExpiryMinutes: number;
    readonly addSecurityRecommendation: boolean;
    readonly otpButton: 'COPY_CODE';
  };
}

/** What a renderer hands the processor for a WhatsApp dispatch: what is SENT, and what a human can read. */
export interface WhatsAppRendered {
  readonly templateName: string;
  readonly languageCode: string;
  /** Ordered. variables[i] fills placeholder {{i+1}}. */
  readonly variables: readonly string[];
  /**
   * The same message as a person would read it. NOT sent: WhatsApp has no subject, and the body here
   * is the template with the variables put in. It exists because notification_dispatches keeps
   * rendered_subject and rendered_body for the screens and the manual-paste fallback that read them
   * (see migration 108). It is produced from `variables` by renderTemplatePreview, so it cannot drift
   * from what is sent.
   */
  readonly preview: { readonly subject: string; readonly body: string };
}

export const DEFAULT_TEMPLATE_LANGUAGE = 'en';

/**
 * The pre-alert, as a WhatsApp message.
 *
 * It is the only SENDABLE template because it is the only one with a renderer and outbox routing,
 * and its content is the one the client has confirmed (docs/pre-alert-template.md, from the pre-alert
 * format Broekman supplied). The other entries in the catalogue are drafts for Broekman to settle
 * before submission (OQ-070), and stay unsendable until their renderers exist.
 *
 * WHAT IS IN IT, from that document. The header (A.1: reference, MAWB), the master block (A.2:
 * carrier and flight, origin, destination, ETD, ETA) and the audience-scoped totals of the repeating
 * LR block (A.3: how many LRs this copy covers, and their pieces).
 *
 * WHAT IS DELIBERATELY NOT. A template has a fixed number of placeholders and the LR block repeats,
 * so LR-level detail (consignor, consignee, references) cannot be expressed here and stays in the
 * email and in-app copies. Weights are left out on purpose: which weight governs billing is the open
 * client question Q-06, the email carries the caveat that says so, and a summary message has no room
 * for it. Actual times (ATD, ATA) are left out because a pre-alert is generated at MAWB entry, before
 * either exists. Each recipient's copy is scoped exactly as the email's is: a customer's counts cover
 * that customer's LRs only, the destination agent's cover the whole MAWB.
 *
 * The wording is a DRAFT for the founder and the client to settle before submission. The structure,
 * which placeholder holds what, is what the code depends on.
 */
export const PRE_ALERT_SUMMARY_TEMPLATE = {
  name: 'pre_alert_summary',
  languageCode: DEFAULT_TEMPLATE_LANGUAGE,
  category: 'UTILITY',
  kind: 'pre_alert',
  approval: 'not_submitted',
  recipient: 'Destination partner (master-level copy, every LR on the MAWB) and each customer\'s operations contact (customer-level copy, that customer\'s LRs only)',
  trigger: 'Ops sends the pre-alert after a preview; it is generated on MAWB entry (MAWB_ASSIGNED, PRE_ALERT_SENT; OQ-068, OQ-158). CR-37 counts it as the "MAWB assigned with pre-alert" customer message',
  sendable: true,
  body: [
    'Pre-alert {{1}}: an air cargo shipment is booked as below.',
    '',
    'Master air waybill (MAWB): {{2}}',
    'Carrier and flight: {{3}}',
    'Route: from {{4}} to {{5}}',
    'Estimated departure: {{6}}',
    'Estimated arrival: {{7}}',
    '',
    'This pre-alert covers {{8}} lorry receipt(s). Pieces in total: {{9}}.',
    'Please check the details and contact your Broekman operations team if anything is wrong.',
  ].join('\n'),
  variables: [
    { key: 'reference', description: 'Pre-alert document reference, PA/yy/nnnnnn (template A.1).', example: 'PA/26/000001' },
    { key: 'mawb_number', description: 'Master air waybill number (A.1).', example: '098-44556677' },
    { key: 'carrier_flight', description: 'Carrier and flight number joined by a middle dot, or a dash when neither is known (A.2).', example: 'Air India · AI-717' },
    { key: 'origin', description: 'Origin as city and airport code, or a dash (A.2).', example: 'Chennai (MAA)' },
    { key: 'destination', description: 'Destination as city and airport code, or a dash (A.2).', example: 'Mumbai (BOM)' },
    { key: 'etd', description: 'Estimated time of departure in IST with the zone named, or a dash (A.2).', example: '22 Aug 2026, 17:30 IST' },
    { key: 'eta', description: 'Estimated time of arrival in IST with the zone named, or a dash (A.2).', example: '22 Aug 2026, 20:30 IST' },
    { key: 'lr_count', description: 'How many LRs this recipient\'s copy covers: the customer\'s own, or every LR for the destination agent (A.3).', example: '3' },
    { key: 'pieces', description: 'Total pieces across those LRs, or a dash when none of them records a piece count (A.3).', example: '24' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/*
 * The drafted templates (TRZ-250). Wording is a DRAFT for Broekman to settle before submission
 * (OQ-070: Broekman's admins own template text, and every change is re-approved by Meta). What the
 * code will depend on is the name and which placeholder holds what. None is sendable yet.
 *
 * Shared sample values, so one template's example agrees with the next one's.
 */
const EX_LR = 'BLIS/MAA/26/000990';
const EX_JOB = 'JOB-000123';
const EX_BOOKING = 'REQ-1A2B3C4D';
const EX_VEHICLE = 'TN01AB1234';

/** Booking received: the customer's request has landed and waits for ops (OQ-029, OQ-030). */
export const BOOKING_RECEIVED_TEMPLATE = {
  name: 'booking_received', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer booking contact (OQ-064, OQ-069)',
  trigger: 'A booking is recorded as Received, from WhatsApp, email or phone (BOOKING_CREATED; OQ-029, OQ-064)',
  body: [
    'We have received your booking request {{1}}.',
    '',
    'Shipper: {{2}}',
    'Pieces: {{3}}',
    'Ready time: {{4}}',
    '',
    'Our operations team will review it and confirm shortly.',
  ].join('\n'),
  variables: [
    { key: 'booking_reference', description: 'The booking reference the customer can quote, REQ- and eight characters (portal_booking_reference, migration 035).', example: EX_BOOKING },
    { key: 'shipper', description: 'The party the goods are collected from, by its canonical name (OQ-135).', example: 'Sample Industries Pvt Ltd' },
    { key: 'pieces', description: 'Pieces stated on the booking, or a dash.', example: '8' },
    { key: 'ready_time', description: 'When the cargo is ready for pickup, in IST with the zone named, or a dash.', example: '23 Aug 2026, 10:00 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Booking accepted. CR-37 names it "booking confirmed", the first of the six customer messages. */
export const BOOKING_CONFIRMED_TEMPLATE = {
  // kind null, not milestone: the outbox does not route BOOKING_CONVERTED as a milestone event.
  name: 'booking_confirmed', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer booking contact (OQ-064, OQ-069)',
  trigger: 'Ops accepts the booking and the LR is created (OQ-029; BOOKING_CONVERTED in today\'s build). CR-37 message 1 of 6',
  body: [
    'Your booking {{1}} is confirmed.',
    '',
    'LR number: {{2}}',
    'Pickup window: {{3}}',
    '',
    'We will tell you when a vehicle is assigned.',
  ].join('\n'),
  variables: [
    { key: 'booking_reference', description: 'The booking reference from booking_received.', example: EX_BOOKING },
    { key: 'lr_number', description: 'The LR created from the booking, in the client\'s convention (OQ-014, still open).', example: EX_LR },
    { key: 'pickup_window', description: 'The planned pickup time in IST with the zone named, or "to be confirmed".', example: '23 Aug 2026, 10:00 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** The pickup request to a transport vendor, with the job number as the common reference (OQ-017). */
export const PICKUP_REQUEST_TEMPLATE = {
  name: 'pickup_request', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Transport vendor, on the number held on the vendor master (OQ-017, OQ-064)',
  trigger: 'Ops assigns a vendor to a pickup (OQ-016, OQ-017; built under TRZ-210)',
  body: [
    'New pickup request for job {{1}}.',
    '',
    'Pickup from: {{2}}',
    'Ready time: {{3}}',
    'Pieces: {{4}}',
    'Approximate weight: {{5}}',
    'Take to: {{6}}',
    '',
    'Reply with the job number, vehicle number, driver first name and driver phone, separated by spaces. Or fill them in here: {{7}}',
    '',
    'Thank you.',
  ].join('\n'),
  variables: [
    { key: 'job_number', description: 'The master-level job number vendors quote (OQ-018). Its format is not yet decided.', example: EX_JOB },
    { key: 'pickup_address', description: 'Shipper name and pickup address on one line.', example: 'Sample Industries, Plot 14, Ambattur Industrial Estate, Chennai 600058' },
    { key: 'ready_time', description: 'When the cargo is ready, in IST with the zone named.', example: '23 Aug 2026, 10:00 IST' },
    { key: 'pieces', description: 'Pieces to collect, or a dash.', example: '8' },
    { key: 'approx_weight', description: 'Declared weight with its unit, so the vendor can choose a vehicle, or a dash.', example: '152 kg' },
    { key: 'drop_point', description: 'Where the truck delivers: the origin cargo terminal or branch.', example: 'Chennai airport cargo terminal (MAA)' },
    { key: 'vendor_link', description: 'The vendor link page with the four reply fields the body asks for (OQ-017; Brief 4). The link stays in the body: Meta accepts a plain https link there in a UTILITY template, so Broekman approves this wording once.', example: 'https://app.trizel.ai/v/7Hq2Lm' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Vehicle assigned: vehicle number and the driver's FIRST NAME only. The phone stays internal. */
export const VEHICLE_ASSIGNED_TEMPLATE = {
  name: 'vehicle_assigned', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: 'vehicle_assignment',
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer operations contact (issue #253, OQ-069, OQ-137)',
  trigger: 'The vendor reply fills the vehicle and driver on the job (OQ-017; VEHICLE_NUMBER_NOTIFICATION in today\'s build)',
  body: [
    'A vehicle is assigned for LR {{1}}.',
    '',
    'Vehicle number: {{2}}',
    'Driver: {{3}}',
    'Pickup window: {{4}}',
    '',
    'We will update you when your shipment is picked up.',
  ].join('\n'),
  variables: [
    { key: 'lr_number', description: 'The customer\'s LR.', example: EX_LR },
    { key: 'vehicle_number', description: 'The vehicle registration number from the vendor reply.', example: EX_VEHICLE },
    { key: 'driver_first_name', description: 'The driver\'s first name ONLY. The driver\'s phone number is internal and never sent to a customer (OQ-137, 1A-NOT-010).', example: 'Ravi' },
    { key: 'pickup_window', description: 'The planned pickup time in IST with the zone named, or a dash.', example: '23 Aug 2026, 10:00 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Picked up. CR-37 message 2 of 6. */
export const SHIPMENT_PICKED_UP_TEMPLATE = {
  name: 'shipment_picked_up', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: 'milestone',
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer operations contact, if the customer has opted in to this milestone (OQ-031, OQ-064)',
  trigger: 'The driver completes the pickup (PICKUP_COMPLETED). CR-37 message 2 of 6',
  body: [
    'Your shipment for LR {{1}} has been picked up.',
    '',
    'Pieces: {{2}}',
    'Picked up: {{3}}',
    '',
    'We will keep you updated as it moves.',
  ].join('\n'),
  variables: [
    { key: 'lr_number', description: 'The customer\'s LR.', example: EX_LR },
    { key: 'pieces', description: 'Pieces the driver counted at pickup, else the booked count, or a dash.', example: '8' },
    { key: 'picked_up_at', description: 'Pickup time in IST with the zone named.', example: '23 Aug 2026, 10:40 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Staff alert: the truck has left for the airport (OQ-083, OQ-144). */
export const TRUCK_DEPARTED_FOR_AIRPORT_TEMPLATE = {
  name: 'truck_departed_for_airport', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman airport team at the origin airport (OQ-083, 1A-MOB-015)',
  trigger: 'The vendor driver taps "Departed for airport" on the job link, or ops marks it on the desktop (TRUCK_DEPARTED; OQ-144)',
  body: [
    'Truck {{1}} has left for the airport with job {{2}}.',
    '',
    'Pieces: {{3}}',
    'Departed: {{4}}',
    'Expected at the cargo terminal: {{5}}',
    '',
    'Please be ready to receive it.',
  ].join('\n'),
  variables: [
    { key: 'vehicle_number', description: 'The vehicle registration number.', example: EX_VEHICLE },
    { key: 'job_number', description: 'The master-level job number (OQ-018).', example: EX_JOB },
    { key: 'pieces', description: 'Pieces on the truck, or a dash.', example: '8' },
    { key: 'departed_at', description: 'Departure time in IST with the zone named.', example: '23 Aug 2026, 13:15 IST' },
    { key: 'expected_arrival', description: 'Expected arrival at the cargo terminal in IST, or a dash.', example: '23 Aug 2026, 14:30 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Staff alert: what the airport team should expect today (OQ-083, 1A-OPS-008). */
export const AIRPORT_PRE_ARRIVAL_TEMPLATE = {
  name: 'airport_pre_arrival', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman airport team assigned to that airport (OQ-083, 1A-OPS-008)',
  trigger: 'Sent with the day\'s expected arrivals at that airport, so the receiving team is ready (1A-OPS-008); no event exists yet',
  body: [
    'Expected at {{1}} today: {{2}} job(s), {{3}} pieces in total.',
    '',
    'Next arrival: job {{4}}, expected {{5}}.',
    '',
    'The full list is in your task list in the Trizel app.',
  ].join('\n'),
  variables: [
    { key: 'airport', description: 'The cargo terminal, as city and airport code.', example: 'Chennai cargo terminal (MAA)' },
    { key: 'job_count', description: 'Jobs expected there today.', example: '4' },
    { key: 'total_pieces', description: 'Pieces across those jobs, or a dash.', example: '37' },
    { key: 'next_job_number', description: 'The job expected first.', example: EX_JOB },
    { key: 'next_expected_at', description: 'When it is expected, in IST with the zone named.', example: '23 Aug 2026, 14:30 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Delivered. CR-37 message 4 of 6 (message 3 is the pre-alert). */
export const SHIPMENT_DELIVERED_TEMPLATE = {
  name: 'shipment_delivered', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: 'milestone',
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer operations contact, if the customer has opted in to this milestone (OQ-031, OQ-064)',
  trigger: 'Ops marks the shipment Delivered (DELIVERY_COMPLETED; OQ-025). CR-37 message 4 of 6',
  body: [
    'Your shipment for LR {{1}} has been delivered.',
    '',
    'Delivered: {{2}}',
    'Received by: {{3}}',
    '',
    'The proof of delivery will follow.',
  ].join('\n'),
  variables: [
    { key: 'lr_number', description: 'The customer\'s LR.', example: EX_LR },
    { key: 'delivered_at', description: 'Delivery time in IST with the zone named.', example: '24 Aug 2026, 11:05 IST' },
    { key: 'received_by', description: 'The recipient name the driver captured, or a dash. Consignee details go only to the customer that owns the LR (1A-PRT-009).', example: 'S. Kumar' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Proof of delivery available. CR-37 message 5 of 6. */
export const POD_AVAILABLE_TEMPLATE = {
  name: 'pod_available', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: 'milestone',
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer operations contact, if the customer has opted in to this milestone (OQ-031, OQ-064)',
  trigger: 'The POD photo is captured (POD_CAPTURED). CR-37 message 5 of 6',
  body: [
    'The proof of delivery for LR {{1}} is now available.',
    '',
    'Delivered: {{2}}',
    'View or download it here: {{3}}',
    '',
    'Contact your Broekman operations team if anything is missing.',
  ].join('\n'),
  variables: [
    { key: 'lr_number', description: 'The customer\'s LR.', example: EX_LR },
    { key: 'delivered_at', description: 'Delivery time in IST with the zone named.', example: '24 Aug 2026, 11:05 IST' },
    { key: 'pod_link', description: 'Link to the POD in the minimum portal (OQ-002). The link stays in the body (see the vendor_link note).', example: 'https://app.trizel.ai/s/AbC123' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Invoice issued, with a link. CR-37 message 6 of 6. The PDF itself goes by email (OQ-064). */
export const INVOICE_RAISED_TEMPLATE = {
  name: 'invoice_raised', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: 'invoice_notice',
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer billing contact (OQ-064, OQ-069)',
  trigger: 'Finance finalises the invoice and its IRN is obtained (INVOICE_ISSUED; OQ-055). CR-37 message 6 of 6',
  body: [
    'Tax invoice {{1}} has been issued.',
    '',
    'Invoice date: {{2}}',
    'Amount: {{3}}',
    'Due date: {{4}}',
    'View or download it here: {{5}}',
    '',
    'The invoice PDF has also been sent by email.',
  ].join('\n'),
  variables: [
    { key: 'invoice_number', description: 'The invoice number in the Trizel series (1A-FIN-003: at most 16 characters; the prefix is for Broekman Finance to confirm).', example: 'TZMAA/2627/00001' },
    { key: 'invoice_date', description: 'Invoice date.', example: '25 Aug 2026' },
    { key: 'amount', description: 'Grand total in INR with Indian digit grouping.', example: 'INR 1,18,000.00' },
    { key: 'due_date', description: 'Invoice date plus the customer\'s payment term (1A-FIN-039).', example: '24 Sep 2026' },
    { key: 'invoice_link', description: 'Link to the invoice in the minimum portal (OQ-002, OQ-071). The link stays in the body (see the vendor_link note).', example: 'https://app.trizel.ai/i/XyZ789' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** PO nearing exhaustion: invoicing is held once it is exhausted, so the customer is told early. */
export const PO_NEARING_EXHAUSTION_TEMPLATE = {
  name: 'po_nearing_exhaustion', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: 'spend_alert',
  approval: 'not_submitted', sendable: false,
  recipient: 'Customer billing contact, with Broekman ops and finance copied (OQ-048, OQ-064)',
  trigger: 'A purchase order crosses its alert threshold, 80% by default and configurable per PO (SPEND_THRESHOLD_REACHED; OQ-048, OQ-049)',
  body: [
    'Purchase order {{1}} has reached {{2}} of its authorised value.',
    '',
    'Authorised value: {{3}}',
    'Remaining balance: {{4}}',
    '',
    'Invoices cannot be raised against this purchase order once it is exhausted.',
  ].join('\n'),
  variables: [
    { key: 'po_number', description: 'The customer\'s purchase order number.', example: '4500012345' },
    { key: 'used_percent', description: 'How much of the authorised value is used.', example: '80%' },
    { key: 'authorised_value', description: 'The PO\'s authorised value in INR with Indian digit grouping.', example: 'INR 10,00,000.00' },
    { key: 'remaining_balance', description: 'What remains in INR with Indian digit grouping.', example: 'INR 2,00,000.00' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Staff alert: a customer rate card is about to expire (OQ-143, 1A-RAT-011). */
export const RATE_CARD_EXPIRING_TEMPLATE = {
  name: 'rate_card_expiring', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman ops and finance users (OQ-143). OQ-064 lists in-app and email for internal alerts; WhatsApp is the extra channel this draft prepares',
  trigger: 'A customer rate card is 30, 15 or 7 days from expiry, lead times configurable (OQ-143)',
  body: [
    'Rate card {{1}} for {{2}} expires in {{3}} days, on {{4}}.',
    '',
    'Please load or approve the renewed rates before then, or new bookings will need manual rating.',
  ].join('\n'),
  variables: [
    { key: 'rate_card_name', description: 'The rate card\'s name.', example: 'Air domestic 2026-27' },
    { key: 'customer_name', description: 'The customer it belongs to, by canonical name.', example: 'Sample Industries Pvt Ltd' },
    { key: 'days_left', description: 'Days until it expires.', example: '30' },
    { key: 'expiry_date', description: 'The last day it is valid.', example: '30 Sep 2026' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Staff alert: a vendor tariff is about to expire (OQ-143, 1A-RAT-011). */
export const VENDOR_TARIFF_EXPIRING_TEMPLATE = {
  name: 'vendor_tariff_expiring', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman ops and finance users (OQ-143). OQ-064 lists in-app and email for internal alerts; WhatsApp is the extra channel this draft prepares',
  trigger: 'A vendor tariff is 30, 15 or 7 days from expiry, lead times configurable (OQ-143)',
  body: [
    'Vendor tariff {{1}} for {{2}} expires in {{3}} days, on {{4}}.',
    '',
    'Please load the renewed tariff before then, so that costs and accruals stay correct.',
  ].join('\n'),
  variables: [
    { key: 'tariff_name', description: 'The tariff\'s name.', example: 'MAA pickup 2026-27' },
    { key: 'vendor_name', description: 'The vendor it belongs to.', example: 'Chennai Road Carriers' },
    { key: 'days_left', description: 'Days until it expires.', example: '15' },
    { key: 'expiry_date', description: 'The last day it is valid.', example: '15 Sep 2026' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Staff alert: a customer PO is about to reach its expiry date (OQ-143). */
export const PO_EXPIRING_TEMPLATE = {
  name: 'po_expiring', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman ops and finance users (OQ-143). OQ-064 lists in-app and email for internal alerts; WhatsApp is the extra channel this draft prepares',
  trigger: 'A customer PO is 30, 15 or 7 days from its expiry date, lead times configurable (OQ-143)',
  body: [
    'Purchase order {{1}} for {{2}} expires in {{3}} days, on {{4}}.',
    '',
    'Remaining balance: {{5}}',
    '',
    'Please ask the customer for a new purchase order before then.',
  ].join('\n'),
  variables: [
    { key: 'po_number', description: 'The customer\'s purchase order number.', example: '4500012345' },
    { key: 'customer_name', description: 'The customer, by canonical name.', example: 'Sample Industries Pvt Ltd' },
    { key: 'days_left', description: 'Days until it expires.', example: '7' },
    { key: 'expiry_date', description: 'The PO\'s expiry date.', example: '31 Aug 2026' },
    { key: 'remaining_balance', description: 'What remains in INR with Indian digit grouping.', example: 'INR 2,00,000.00' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/** Staff alert: something urgent in the field that cannot wait for the task list (OQ-083). */
export const URGENT_FIELD_ALERT_TEMPLATE = {
  name: 'urgent_field_alert', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'UTILITY', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman ops and airport staff responsible for the job (OQ-083)',
  trigger: 'An urgent field item is raised, for example a failed delivery or damaged cargo (OQ-034, OQ-083); no event exists yet',
  body: [
    'Urgent: {{1}} on job {{2}}.',
    '',
    'Details: {{3}}',
    'Raised by {{4}} at {{5}}.',
    '',
    'Please act on it now and update the job in Trizel.',
  ].join('\n'),
  variables: [
    { key: 'issue', description: 'What happened, in a few words.', example: 'Delivery failed' },
    { key: 'job_number', description: 'The master-level job number (OQ-018).', example: EX_JOB },
    { key: 'details', description: 'The reason or remark recorded with it.', example: 'Consignee premises closed' },
    { key: 'raised_by', description: 'Who raised it: a person, or the vendor link.', example: 'Ops desk' },
    { key: 'raised_at', description: 'When, in IST with the zone named.', example: '24 Aug 2026, 09:20 IST' },
  ],
} as const satisfies WhatsAppTemplateDefinition;

/**
 * The field sign-in code, by WhatsApp because there is no SMS (OQ-067). For Broekman's own airport
 * and ops staff on the field app (1A-IAM-002); vendor drivers never sign in, they use a job link.
 *
 * An AUTHENTICATION template is not free text: Meta supplies the wording and we choose only the
 * settings below. `body` records the text Meta renders, so the preview is honest, and the review rules
 * for UTILITY bodies (no leading placeholder) do not apply to it. Because an expiry is set, Meta also
 * adds the footer "This code expires in 5 minutes.", which is not part of the body.
 */
export const FIELD_SIGN_IN_CODE_TEMPLATE = {
  name: 'field_sign_in_code', languageCode: DEFAULT_TEMPLATE_LANGUAGE, category: 'AUTHENTICATION', kind: null,
  approval: 'not_submitted', sendable: false,
  recipient: 'Broekman airport and ops staff signing in to the field app (1A-IAM-002, OQ-067)',
  trigger: 'A staff member asks for a sign-in code on the field app (TRZ-043)',
  body: '{{1}} is your verification code. For your security, do not share this code.',
  variables: [
    { key: 'code', description: 'The one-time sign-in code.', example: '482913' },
  ],
  authentication: {
    // Five minutes is the demonstration sign-in's code life (packages/demo-api/server.ts); TRZ-043 confirms the real one.
    codeExpiryMinutes: 5,
    addSecurityRecommendation: true,
    otpButton: 'COPY_CODE',
  },
} as const satisfies WhatsAppTemplateDefinition;

/**
 * Every template issue #253 asks Meta to approve, in the order a shipment meets them (TRZ-250).
 * domestic/docs/whatsapp-template-catalogue.md lists the same names, and a test fails if they differ.
 */
export const WHATSAPP_CATALOGUE: readonly WhatsAppTemplateDefinition[] = [
  BOOKING_RECEIVED_TEMPLATE,
  BOOKING_CONFIRMED_TEMPLATE,
  PICKUP_REQUEST_TEMPLATE,
  VEHICLE_ASSIGNED_TEMPLATE,
  SHIPMENT_PICKED_UP_TEMPLATE,
  TRUCK_DEPARTED_FOR_AIRPORT_TEMPLATE,
  AIRPORT_PRE_ARRIVAL_TEMPLATE,
  PRE_ALERT_SUMMARY_TEMPLATE,
  SHIPMENT_DELIVERED_TEMPLATE,
  POD_AVAILABLE_TEMPLATE,
  INVOICE_RAISED_TEMPLATE,
  PO_NEARING_EXHAUSTION_TEMPLATE,
  RATE_CARD_EXPIRING_TEMPLATE,
  VENDOR_TARIFF_EXPIRING_TEMPLATE,
  PO_EXPIRING_TEMPLATE,
  URGENT_FIELD_ALERT_TEMPLATE,
  FIELD_SIGN_IN_CODE_TEMPLATE,
];

/** Every template the system can SEND today: the sendable part of the catalogue. Lookups below read only this. */
export const WHATSAPP_TEMPLATES: readonly WhatsAppTemplateDefinition[] = WHATSAPP_CATALOGUE.filter((t) => t.sendable);

export function findWhatsAppTemplate(name: string, languageCode: string): WhatsAppTemplateDefinition | undefined {
  return WHATSAPP_TEMPLATES.find((t) => t.name === name && t.languageCode === languageCode);
}

/** The template that carries a notification kind, or undefined while that kind has none. */
export function whatsAppTemplateFor(
  kind: NotificationKind,
  languageCode: string = DEFAULT_TEMPLATE_LANGUAGE,
): WhatsAppTemplateDefinition | undefined {
  return WHATSAPP_TEMPLATES.find((t) => t.kind === kind && t.languageCode === languageCode);
}

/** The placeholder numbers in a template body, in order of appearance. */
export function placeholdersOf(body: string): number[] {
  return [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
}

/**
 * Make a value fit a template placeholder: one line, no runs of spaces, never empty.
 *
 * A body placeholder is inline text. The Cloud API has rejected values with line breaks, tabs or long
 * runs of spaces in them, and rejects an empty one, so every whitespace run collapses to one space
 * and an empty value becomes a dash (the same convention the email renderer uses for "not known").
 * Collapsing costs nothing if that rule is ever relaxed. Not re-verified against Meta's 2026 error
 * pages, which describe the failure only as "not in the format the template specifies" (132012).
 */
export function sanitiseTemplateVariable(value: string | null | undefined): string {
  const one = String(value ?? '').replace(/\s+/g, ' ').trim();
  return one === '' ? '-' : one;
}

/**
 * The driver's first name for `vehicle_assigned` {{3}}, from the full name the vehicle event carries.
 *
 * The VEHICLE_NUMBER_NOTIFICATION payload has `driver_name` (the driver's full name, drivers.full_name)
 * and no first-name field, so whoever writes this template's renderer would otherwise pass the full name
 * straight in. OQ-137 allows the first name only. This keeps the first word, so "Ravi Kumar" becomes
 * "Ravi", and an unknown name becomes the usual dash. The renderer must fill {{3}} through this helper.
 */
export function driverFirstNameVariable(driverName: string | null | undefined): string {
  const first = sanitiseTemplateVariable(driverName).split(' ')[0] ?? '';
  return sanitiseTemplateVariable(first);
}

/** The template as a person would read it, with the variables put in. Pure; used for the stored preview. */
export function renderTemplatePreview(template: WhatsAppTemplateDefinition, variables: readonly string[]): string {
  if (variables.length !== template.variables.length) {
    throw new Error(
      `WhatsApp template ${template.name}/${template.languageCode} takes ${template.variables.length} variables, got ${variables.length}.`,
    );
  }
  return template.body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => variables[Number(n) - 1] ?? '');
}
