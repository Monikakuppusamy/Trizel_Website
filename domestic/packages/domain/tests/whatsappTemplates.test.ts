/**
 * WhatsApp templates · the catalogue, the sanitiser, and the template-shaped pre-alert renderer.
 * Pure: no database, no network, nothing sent.
 *
 * The catalogue tests are Meta's published template-review rules turned into assertions, because a
 * template that breaks one is rejected at submission days after the code that produced it merged:
 * placeholders numbered 1..n with no gaps, a body that neither starts nor ends with a placeholder
 * ("dangling parameter"), at most 1024 characters, and a sample value for every placeholder.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  WHATSAPP_TEMPLATES, WHATSAPP_CATALOGUE, PRE_ALERT_SUMMARY_TEMPLATE, VEHICLE_ASSIGNED_TEMPLATE, FIELD_SIGN_IN_CODE_TEMPLATE,
  findWhatsAppTemplate, whatsAppTemplateFor, placeholdersOf,
  sanitiseTemplateVariable, renderTemplatePreview, driverFirstNameVariable, DEFAULT_TEMPLATE_LANGUAGE,
} from '../src/whatsappTemplates.js';
import { renderPreAlert, renderPreAlertTemplate, type PreAlertDocument, type PreAlertLrBlock } from '../src/notificationRender.js';

const C1 = 'cust-1', C2 = 'cust-2';
const lr = (over: Partial<PreAlertLrBlock> & { lrNumber: string; customerId: string }): PreAlertLrBlock => ({
  houseRecordId: `hr-${over.lrNumber}`, lrCreatedAt: '2026-08-20T04:30:00Z', customerName: over.customerId === C1 ? 'Sample Industries' : 'Southern Textiles',
  consignor: { name: 'Harbour Chemicals', address: 'Manali, Chennai', pin: '600068' },
  consignee: { name: 'Deccan Labs', address: 'Jubilee Hills, Hyderabad', pin: '500033', gstin: '36GGGGG6666G1Z5' },
  pieces: 8, commodity: 'Laboratory reagents', packaging: 'Carton',
  declaredKg: 152, actualKg: 152, airportKg: null, airlineKg: 154, volumetricKg: 120, chargeableKg: 154,
  invoiceNumbers: ['INV-771'], ewayBills: ['881234567890'], parts: [{ value: 'PN-9', quantity: 4 }],
  paymentMode: 'to_pay', sfrNumber: null, ...over,
});
/** Built so that its WhatsApp variables are exactly the samples the catalogue submits to Meta. */
const doc: PreAlertDocument = {
  reference: 'PA/26/000001', generatedAt: '2026-08-22T09:00:00Z', mawbNumber: '098-44556677', tenantName: 'Broekman Demo',
  mode: 'air_d2d', carrierName: 'Air India', flightNumber: 'AI-717',
  originCode: 'MAA', originCity: 'Chennai', destinationCode: 'BOM', destinationCity: 'Mumbai',
  etd: '2026-08-22T12:00:00Z', atd: null, eta: '2026-08-22T15:00:00Z', ata: null, mawbAssignedAt: '2026-08-22T08:55:00Z',
  lrs: [lr({ lrNumber: 'BLIS/MAA/26/000990', customerId: C1 }), lr({ lrNumber: 'BLIS/MAA/26/000991', customerId: C1 }),
        lr({ lrNumber: 'BLIS/MAA/26/000985', customerId: C2, consignee: { name: 'Garden City Motors', address: 'Whitefield, Bengaluru' } })],
};
const bare: PreAlertDocument = {
  ...doc, carrierName: null, flightNumber: null, originCode: null, originCity: null, destinationCode: null, destinationCity: null,
  etd: null, eta: null, lrs: [lr({ lrNumber: 'BLIS/MAA/26/000777', customerId: C1, pieces: null })],
};

describe('the catalogue · what Meta will be asked to approve', () => {
  it('has at least one template, and every (name, language) is unique', () => {
    expect(WHATSAPP_TEMPLATES.length).toBeGreaterThan(0);
    const ids = WHATSAPP_CATALOGUE.map((t) => `${t.name}/${t.languageCode}`);
    expect(new Set(ids).size, `duplicate template: ${ids.join(', ')}`).toBe(ids.length);
  });

  it.each(WHATSAPP_CATALOGUE.map((t) => [`${t.name}/${t.languageCode}`, t] as const))('%s obeys the template-review rules', (_id, t) => {
    expect(t.name, 'Meta: lowercase letters, digits, underscores').toMatch(/^[a-z0-9_]{1,512}$/);
    expect(['UTILITY', 'MARKETING', 'AUTHENTICATION']).toContain(t.category);
    expect(t.languageCode).toMatch(/^[a-z]{2}(_[A-Z]{2})?$/);
    expect(t.body.length, 'Meta: body at most 1024 characters').toBeLessThanOrEqual(1024);
    expect(t.recipient.length, 'every entry names who receives it').toBeGreaterThan(0);
    expect(t.trigger.length, 'every entry names what sends it').toBeGreaterThan(0);

    const nums = placeholdersOf(t.body);
    expect(nums, 'positional placeholders must be {{1}}..{{n}}, in order, with no gap and no repeat')
      .toEqual(Array.from({ length: t.variables.length }, (_, i) => i + 1));

    const body = t.body.trim();
    // An AUTHENTICATION body is Meta's own preset text, which opens with the code; the dangling-
    // parameter rule is for text we write.
    if (t.category !== 'AUTHENTICATION') {
      expect(body.startsWith('{{'), 'a body may not START with a placeholder').toBe(false);
    }
    expect(body.endsWith('}}'), 'a body may not END with a placeholder').toBe(false);
    expect(body, 'two placeholders may not touch').not.toMatch(/\}\}\s*\{\{/);
    expect(t.body, 'no placeholder other than a plain positional number').not.toMatch(/\{\{(?!\d+\}\})/);

    expect(t.variables.length).toBeGreaterThan(0);
    expect(new Set(t.variables.map((v) => v.key)).size, 'variable keys are unique').toBe(t.variables.length);
    for (const v of t.variables) {
      expect(v.key).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(v.description.length, `${v.key} needs a description`).toBeGreaterThan(0);
      expect(v.example, `${v.key}: Meta rejects a placeholder with no sample`).not.toBe('');
      expect(v.example, `${v.key}: the sample is itself a clean single line`).toBe(sanitiseTemplateVariable(v.example));
    }
  });

  it('keeps the template text and the variable list in step: the pre-alert has nine, in a stated order', () => {
    expect(PRE_ALERT_SUMMARY_TEMPLATE.variables.map((v) => v.key)).toEqual(
      ['reference', 'mawb_number', 'carrier_flight', 'origin', 'destination', 'etd', 'eta', 'lr_count', 'pieces']);
  });

  it('is findable by name and language, and by the notification kind it carries', () => {
    expect(findWhatsAppTemplate('pre_alert_summary', 'en')).toBe(PRE_ALERT_SUMMARY_TEMPLATE);
    expect(findWhatsAppTemplate('pre_alert_summary', 'ta')).toBeUndefined();
    expect(findWhatsAppTemplate('nope', 'en')).toBeUndefined();
    expect(whatsAppTemplateFor('pre_alert')).toBe(PRE_ALERT_SUMMARY_TEMPLATE);
    expect(DEFAULT_TEMPLATE_LANGUAGE).toBe('en');
  });

  it('can SEND only the pre-alert, because it is the only template with a renderer and outbox routing', () => {
    // This pins the current scope. Making a drafted template sendable is deliberate work (a renderer,
    // routing in outboxProcessor.ts, then `sendable: true`); until then its kind records a visible
    // skipped dispatch. If this fails because you did that, you have the checklist in whatsappTemplates.ts.
    expect(WHATSAPP_TEMPLATES.map((t) => t.name)).toEqual(['pre_alert_summary']);
    expect(WHATSAPP_TEMPLATES.map((t) => t.kind)).toEqual(['pre_alert']);
    for (const kind of ['milestone', 'vehicle_assignment', 'spend_alert', 'invoice_notice'] as const) {
      expect(whatsAppTemplateFor(kind), kind).toBeUndefined();
    }
  });

  it('never lets a drafted template be found for sending, so drafting one cannot switch a send on', () => {
    for (const t of WHATSAPP_CATALOGUE.filter((d) => !d.sendable)) {
      expect(findWhatsAppTemplate(t.name, t.languageCode), t.name).toBeUndefined();
    }
  });

  it('lets at most one sendable template carry each (kind, language), because the outbox chooses by kind', () => {
    // One kind covers several events (every milestone event is `milestone`), so a second sendable
    // template of the same kind would be sent for the first one's events. Choose by event before then.
    const ids = WHATSAPP_TEMPLATES.filter((t) => t.kind !== null).map((t) => `${t.kind}/${t.languageCode}`);
    expect(new Set(ids).size, `two sendable templates share a kind: ${ids.join(', ')}`).toBe(ids.length);
  });

  it('keeps AUTHENTICATION templates unsendable until the adapter sends the code button parameter', () => {
    for (const t of WHATSAPP_CATALOGUE.filter((d) => d.category === 'AUTHENTICATION')) expect(t.sendable, t.name).toBe(false);
  });

  it('claims no approval it does not have: none has been submitted to Meta', () => {
    // approval is data about the outside world. It may only change when Meta has actually decided, and
    // the day it does the person changing it should read the "what remains" list in the PR that added
    // this channel: approval alone does not make a send possible. TRZ-250 submits nothing.
    for (const t of WHATSAPP_CATALOGUE) expect(t.approval, `${t.name}/${t.languageCode}`).toBe('not_submitted');
  });
});

describe('the catalogue · every message issue #253 (TRZ-250) asks for', () => {
  it('holds exactly the Phase 1 set: the OQ-064 table, the six CR-37 messages, the OQ-083 alerts and the sign-in code', () => {
    expect(WHATSAPP_CATALOGUE.map((t) => t.name)).toEqual([
      'booking_received',            // OQ-064
      'booking_confirmed',           // OQ-064 "accepted"; CR-37 1 of 6
      'pickup_request',              // OQ-064, OQ-017
      'vehicle_assigned',            // issue #253, OQ-137
      'shipment_picked_up',          // CR-37 2 of 6
      'truck_departed_for_airport',  // OQ-083, OQ-144
      'airport_pre_arrival',         // OQ-083
      'pre_alert_summary',           // OQ-064, OQ-068; CR-37 3 of 6
      'shipment_delivered',          // CR-37 4 of 6
      'pod_available',               // CR-37 5 of 6
      'invoice_raised',              // OQ-064 "invoice issued link"; CR-37 6 of 6
      'po_nearing_exhaustion',       // OQ-064, OQ-048
      'rate_card_expiring',          // OQ-143
      'vendor_tariff_expiring',      // OQ-143
      'po_expiring',                 // OQ-143
      'urgent_field_alert',          // OQ-083
      'field_sign_in_code',          // no SMS, OQ-067
    ]);
    for (const t of WHATSAPP_CATALOGUE) expect(t.languageCode, `${t.name}: English only, OQ-070`).toBe('en');
  });

  it('tells a customer the vehicle and the driver\'s first name, never the driver\'s phone (OQ-137, 1A-NOT-010)', () => {
    const keys = VEHICLE_ASSIGNED_TEMPLATE.variables.map((v) => v.key);
    expect(keys).toContain('driver_first_name');
    expect(keys.join(' ')).not.toMatch(/phone|mobile|msisdn|contact/);
    expect(VEHICLE_ASSIGNED_TEMPLATE.body).not.toMatch(/phone|mobile|call/i);
  });

  it('fills the driver slot with the first name only, though the vehicle event carries the full name (OQ-137)', () => {
    // The VEHICLE_NUMBER_NOTIFICATION payload has driver_name (the full name) and no first-name field.
    // This fails if the helper the renderer must use ever passes the surname through.
    expect(driverFirstNameVariable('Ravi Kumar')).toBe('Ravi');
    expect(driverFirstNameVariable('  Ravi   Shankar Kumar \n')).toBe('Ravi');
    expect(driverFirstNameVariable('Ravi')).toBe('Ravi');
    for (const none of [null, undefined, '', '   ']) expect(driverFirstNameVariable(none)).toBe('-');
    const full = 'Firstname Middlename Surname';
    expect(driverFirstNameVariable(full)).not.toContain('Middlename');
    expect(driverFirstNameVariable(full)).not.toContain(' ');
    const sample = VEHICLE_ASSIGNED_TEMPLATE.variables.find((v) => v.key === 'driver_first_name')?.example ?? '';
    expect(sample, 'the sample submitted to Meta is itself a first name').toBe(driverFirstNameVariable(sample));
  });

  it('makes the sign-in code an AUTHENTICATION template with Meta\'s settings and one numeric code', () => {
    expect(FIELD_SIGN_IN_CODE_TEMPLATE.category).toBe('AUTHENTICATION');
    expect(FIELD_SIGN_IN_CODE_TEMPLATE.variables.map((v) => v.key)).toEqual(['code']);
    expect(FIELD_SIGN_IN_CODE_TEMPLATE.variables[0].example).toMatch(/^[0-9]{4,8}$/);
    expect(FIELD_SIGN_IN_CODE_TEMPLATE.authentication.otpButton).toBe('COPY_CODE');
    expect(FIELD_SIGN_IN_CODE_TEMPLATE.authentication.codeExpiryMinutes).toBeGreaterThan(0);
    expect(FIELD_SIGN_IN_CODE_TEMPLATE.body, 'Meta forbids links in an authentication template').not.toMatch(/https?:/);
    for (const t of WHATSAPP_CATALOGUE.filter((d) => d.category === 'AUTHENTICATION')) expect(t.authentication, t.name).toBeDefined();
    for (const t of WHATSAPP_CATALOGUE.filter((d) => d.category !== 'AUTHENTICATION')) expect(t.authentication, t.name).toBeUndefined();
  });
});

describe('the catalogue document · domestic/docs/whatsapp-template-catalogue.md says what the code says', () => {
  // The document is what Broekman reads and what Sai submits from (TRZ-206). Each template is a
  // "### `name`" section with Category, Language and Recipient lines, the body in the first fenced
  // block, and one placeholder row per variable. The at-a-glance table in section 2 lists the names.
  const doc = readFileSync(fileURLToPath(new URL('../../../docs/whatsapp-template-catalogue.md', import.meta.url)), 'utf8')
    .replace(/\r\n/g, '\n');
  const sections = [...doc.matchAll(/^### `([a-z0-9_]+)`\n([\s\S]*?)(?=^### `|^## |(?![\s\S]))/gm)]
    .map((m) => {
      const text = m[2] ?? '';
      return {
        name: m[1] ?? '',
        category: /^- Category: (\w+)$/m.exec(text)?.[1],
        language: /^- Language: (\S+)$/m.exec(text)?.[1],
        recipient: /^- Recipient: (.+)$/m.exec(text)?.[1],
        trigger: /^- Trigger: (.+)$/m.exec(text)?.[1],
        status: /^- Status: (.+)$/m.exec(text)?.[1],
        approval: /^- Meta approval: (.+)$/m.exec(text)?.[1],
        body: /```text\n([\s\S]*?)\n```/.exec(text)?.[1],
        placeholders: [...text.matchAll(/^\| `\{\{(\d+)\}\}` \| `([a-z0-9_]+)` \| .* \| (.+) \|$/gm)]
          .map((r) => ({ n: Number(r[1]), key: r[2], example: r[3] })),
      };
    });
  const glance = [...doc.matchAll(/^\| \d+ \| `([a-z0-9_]+)` \|/gm)].map((m) => m[1]);

  it('lists the same template names as whatsappTemplates.ts, in the same order, in the sections and the table', () => {
    expect(sections.map((s) => s.name)).toEqual(WHATSAPP_CATALOGUE.map((t) => t.name));
    expect(glance).toEqual(WHATSAPP_CATALOGUE.map((t) => t.name));
  });

  it('gives each template the code\'s category in the at-a-glance table, not only its name', () => {
    expect(glanceCategories(doc)).toEqual(WHATSAPP_CATALOGUE.map((t) => [t.name, t.category]));
  });

  it('states the sign-in code life the code uses', () => {
    expect(doc).toContain(`the code expires after ${FIELD_SIGN_IN_CODE_TEMPLATE.authentication.codeExpiryMinutes} minutes`);
  });

  it('keeps every internal reference out of the email to Broekman (section 5)', () => {
    const section5 = doc.slice(doc.indexOf('## 5 '));
    const email = section5.split('\n').filter((l) => l.startsWith('>')).join('\n');
    expect(email.length, 'the email block was found').toBeGreaterThan(500);
    for (const [what, pattern] of INTERNAL_REFERENCES) expect(email, `the email holds ${what}`).not.toMatch(pattern);
  });

  it.each(WHATSAPP_CATALOGUE.map((t) => [t.name, t] as const))('%s says the same thing in the document as in the code', (name, t) => {
    const s = sections.find((x) => x.name === name);
    expect(s, `${name} is missing from the document`).toBeDefined();
    expect(s?.category).toBe(t.category);
    expect(s?.language).toBe(t.languageCode);
    expect(s?.recipient).toBe(t.recipient);
    expect(s?.trigger, `${name}: the document's Trigger line differs from the code`).toBe(t.trigger);
    expect(s?.status, `${name}: the document's Status line does not match sendable`).toBe(STATUS_LINE[String(t.sendable)]);
    expect(s?.approval, `${name}: the document's Meta approval line does not match the code`).toBe(APPROVAL_LINE[t.approval]);
    expect(s?.body, `${name}: the document's body differs from the code`).toBe(t.body);
    expect(s?.placeholders, `${name}: the placeholder table differs from the code`)
      .toEqual(t.variables.map((v, i) => ({ n: i + 1, key: v.key, example: v.example })));
  });
});

/** The words the document uses for the code's `sendable` and `approval` values. */
const STATUS_LINE: Record<string, string> = {
  true: 'sendable today (renderer and outbox routing exist)',
  false: 'draft; not sendable until its renderer and routing exist',
};
const APPROVAL_LINE: Record<string, string> = {
  not_submitted: 'not submitted', pending: 'pending', approved: 'approved', rejected: 'rejected',
};

describe('the Broekman extract · domestic/docs/whatsapp-template-catalogue-broekman.md is what Broekman approves', () => {
  // Sections 2 and 3 of the catalogue, for Broekman, without the internal notes. What Broekman approves
  // must be what is submitted, so the parts Meta sees are compared with the code; the explanatory lines
  // (recipient, trigger) are reworded for an outside reader and are not compared.
  const extract = readFileSync(fileURLToPath(new URL('../../../docs/whatsapp-template-catalogue-broekman.md', import.meta.url)), 'utf8')
    .replace(/\r\n/g, '\n');
  const sections = [...extract.matchAll(/^### `([a-z0-9_]+)`\n([\s\S]*?)(?=^### `|^## |(?![\s\S]))/gm)]
    .map((m) => {
      const text = m[2] ?? '';
      return {
        name: m[1] ?? '',
        category: /^- Category: (\w+)$/m.exec(text)?.[1],
        language: /^- Language: (\S+)$/m.exec(text)?.[1],
        body: /```text\n([\s\S]*?)\n```/.exec(text)?.[1],
        placeholders: [...text.matchAll(/^\| `\{\{(\d+)\}\}` \| `([a-z0-9_]+)` \| .* \| (.+) \|$/gm)]
          .map((r) => ({ n: Number(r[1]), key: r[2], example: r[3] })),
      };
    });
  const glance = [...extract.matchAll(/^\| \d+ \| `([a-z0-9_]+)` \|/gm)].map((m) => m[1]);

  it('lists every template of the code, in the same order, in the sections and the table', () => {
    expect(sections.map((s) => s.name)).toEqual(WHATSAPP_CATALOGUE.map((t) => t.name));
    expect(glance).toEqual(WHATSAPP_CATALOGUE.map((t) => t.name));
  });

  it('gives each template the code\'s category in the at-a-glance table, not only its name', () => {
    expect(glanceCategories(extract)).toEqual(WHATSAPP_CATALOGUE.map((t) => [t.name, t.category]));
  });

  it('states the sign-in code life the code uses', () => {
    expect(extract).toContain(`the code expires after ${FIELD_SIGN_IN_CODE_TEMPLATE.authentication.codeExpiryMinutes} minutes`);
  });

  it.each(WHATSAPP_CATALOGUE.map((t) => [t.name, t] as const))('%s: the extract shows Broekman the text that will be submitted', (name, t) => {
    const s = sections.find((x) => x.name === name);
    expect(s, `${name} is missing from the extract`).toBeDefined();
    expect(s?.category).toBe(t.category);
    expect(s?.language).toBe(t.languageCode);
    expect(s?.body, `${name}: the extract's body differs from the code`).toBe(t.body);
    expect(s?.placeholders, `${name}: the extract's placeholder table differs from the code`)
      .toEqual(t.variables.map((v, i) => ({ n: i + 1, key: v.key, example: v.example })));
  });

  it('carries none of the internal material: no task ID, issue number, code name, build note or person', () => {
    const internal: Array<[string, RegExp]> = [
      ...INTERNAL_REFERENCES,
      ['the internal sections', /^## [345] /m],
      ['internal wording', /canonical name|minimum portal|vendor master|Trizel series/i],
    ];
    for (const [what, pattern] of internal) expect(extract, `the extract holds ${what}`).not.toMatch(pattern);
  });
});

/** What may not reach Broekman, in the extract or in the email: SVaaN's own references and build notes. */
const INTERNAL_REFERENCES: ReadonlyArray<[string, RegExp]> = [
  ['a task ID', /\bTRZ-\d+/],
  ['an issue or pull request number', /(?:issue|PR|pull request)\s*#\d+|(?<![\w{])#\d+\b/i],
  ['a source file', /\b[\w-]+\.(?:ts|tsx|sql)\b/],
  ['a migration', /\bmigration \d+/i],
  ['an event name', /\b[A-Z]+(?:_[A-Z]+){2,}\b/],
  ['a build note', /today's build|no event exists|not sendable|renderer|outbox/i],
  ['a person', /\b(?:Monika|Sai)\b/],
  ['a change request', /\bCR-\d+/],
  ['a brief reference', /\bbrief \d/i],
  ['an open question', /\bOQ-\d+/],
  ['a requirement ID', /\b1A-[A-Z]+-\d+/],
  ['a section of the pre-alert template', /\bA\.\d\b/],
];

/** The at-a-glance table's rows as [name, category]: `| n | \`name\` | CATEGORY | ... |`. */
function glanceCategories(text: string): Array<[string, string]> {
  return [...text.matchAll(/^\| \d+ \| `([a-z0-9_]+)` \| (\w+) \|/gm)].map((m) => [m[1] ?? '', m[2] ?? '']);
}

describe('sanitiseTemplateVariable · a placeholder is one clean line, never empty', () => {
  it('collapses line breaks, tabs and runs of spaces to one space', () => {
    expect(sanitiseTemplateVariable('Air\nIndia\t AI-717')).toBe('Air India AI-717');
    expect(sanitiseTemplateVariable('a      b')).toBe('a b');
    expect(sanitiseTemplateVariable('\r\n  padded  \r\n')).toBe('padded');
  });
  it('turns nothing into a dash, the same convention the email renderer uses for "not known"', () => {
    for (const v of [null, undefined, '', '   ', '\n\t']) expect(sanitiseTemplateVariable(v)).toBe('-');
  });
  it('keeps characters that belong in the message and is idempotent', () => {
    const v = 'Air India · AI-717 ₹4,00,000';
    expect(sanitiseTemplateVariable(v)).toBe(v);
    expect(sanitiseTemplateVariable(sanitiseTemplateVariable('x \n y'))).toBe('x y');
  });
});

describe('renderTemplatePreview · the template as a person would read it', () => {
  it('puts the variables where the placeholders are', () => {
    const body = renderTemplatePreview(PRE_ALERT_SUMMARY_TEMPLATE, PRE_ALERT_SUMMARY_TEMPLATE.variables.map((v) => v.example));
    expect(body).toContain('Pre-alert PA/26/000001: an air cargo shipment is booked as below.');
    expect(body).toContain('Master air waybill (MAWB): 098-44556677');
    expect(body).toContain('Route: from Chennai (MAA) to Mumbai (BOM)');
    expect(body).toContain('This pre-alert covers 3 lorry receipt(s). Pieces in total: 24.');
    expect(body).toContain('contact your Broekman operations team if anything is wrong');
    expect(body).not.toMatch(/reply to this message/i);
    expect(body).not.toMatch(/\{\{|\}\}/);
  });
  it('refuses the wrong number of variables rather than rendering a hole', () => {
    expect(() => renderTemplatePreview(PRE_ALERT_SUMMARY_TEMPLATE, ['only one'])).toThrow(/takes 9 variables, got 1/);
  });
  it('does not re-read a value that looks like a placeholder', () => {
    const vars: string[] = PRE_ALERT_SUMMARY_TEMPLATE.variables.map((v) => v.example);
    vars[0] = '{{2}}';
    expect(renderTemplatePreview(PRE_ALERT_SUMMARY_TEMPLATE, vars)).toContain('Pre-alert {{2}}');
  });
});

describe('renderPreAlertTemplate · the pre-alert as ordered variables, not a blob', () => {
  const value = (vars: readonly string[], key: string) => vars[PRE_ALERT_SUMMARY_TEMPLATE.variables.findIndex((v) => v.key === key)];

  it('names the template and language it was built for', () => {
    const r = renderPreAlertTemplate(doc, { kind: 'document' });
    expect(r.templateName).toBe('pre_alert_summary');
    expect(r.languageCode).toBe('en');
  });

  it('produces exactly the ordered variables docs/pre-alert-template.md Part A calls for', () => {
    expect(renderPreAlertTemplate(doc, { kind: 'document' }).variables).toEqual([
      'PA/26/000001',              // A.1 document reference
      '098-44556677',              // A.1 MAWB
      'Air India · AI-717',        // A.2 carrier / flight
      'Chennai (MAA)',             // A.2 origin
      'Mumbai (BOM)',              // A.2 destination
      '22 Aug 2026, 17:30 IST',    // A.2 ETD, IST with the zone named
      '22 Aug 2026, 20:30 IST',    // A.2 ETA
      '3',                         // A.3 LR count, this copy
      '24',                        // A.3 pieces, this copy
    ]);
  });

  it('sends the very samples the catalogue submits to Meta: what was approved is what is sent', () => {
    expect(renderPreAlertTemplate(doc, { kind: 'document' }).variables)
      .toEqual(PRE_ALERT_SUMMARY_TEMPLATE.variables.map((v) => v.example));
  });

  it('fills the placeholders in the order the catalogue lists them, whatever the data', () => {
    const r = renderPreAlertTemplate(doc, { kind: 'destination_agent' });
    expect(r.variables).toHaveLength(PRE_ALERT_SUMMARY_TEMPLATE.variables.length);
    expect(value(r.variables, 'reference')).toBe('PA/26/000001');
    expect(value(r.variables, 'lr_count')).toBe('3');
  });

  it('scopes a customer\'s copy to that customer\'s LRs: counts never reveal another customer\'s cargo', () => {
    const c1 = renderPreAlertTemplate(doc, { kind: 'customer', customerId: C1 });
    expect(value(c1.variables, 'lr_count')).toBe('2');
    expect(value(c1.variables, 'pieces')).toBe('16');
    const c2 = renderPreAlertTemplate(doc, { kind: 'customer', customerId: C2 });
    expect(value(c2.variables, 'lr_count')).toBe('1');
    expect(value(c2.variables, 'pieces')).toBe('8');
    const agent = renderPreAlertTemplate(doc, { kind: 'destination_agent' });
    expect(value(agent.variables, 'lr_count')).toBe('3');           // the agent handles the whole MAWB
    expect(value(agent.variables, 'pieces')).toBe('24');
    for (const r of [c1, c2, agent]) {
      expect(JSON.stringify(r), 'no LR number or consignee travels in a WhatsApp variable').not.toMatch(/BLIS|Garden City|Deccan/);
    }
  });

  it('shows a dash for what is not known, never an empty placeholder (Meta rejects one)', () => {
    const r = renderPreAlertTemplate(bare, { kind: 'document' });
    expect(value(r.variables, 'carrier_flight')).toBe('-');
    expect(value(r.variables, 'origin')).toBe('-');
    expect(value(r.variables, 'destination')).toBe('-');
    expect(value(r.variables, 'etd')).toBe('-');
    expect(value(r.variables, 'eta')).toBe('-');
    expect(value(r.variables, 'pieces')).toBe('-');                 // no LR records a piece count: unknown, not zero
    expect(value(r.variables, 'lr_count')).toBe('1');
    for (const v of r.variables) expect(v).not.toBe('');
  });

  it('shows a partial route honestly: a city with no code, a code with no city', () => {
    const r = renderPreAlertTemplate({ ...doc, originCode: null, destinationCity: null }, { kind: 'document' });
    expect(value(r.variables, 'origin')).toBe('Chennai');
    expect(value(r.variables, 'destination')).toBe('(BOM)');
  });

  it('hands over single-line values even when the source data has line breaks in it', () => {
    const r = renderPreAlertTemplate({ ...doc, carrierName: 'Air\nIndia', flightNumber: '  AI-717\t' }, { kind: 'document' });
    expect(value(r.variables, 'carrier_flight')).toBe('Air India · AI-717');
    for (const v of r.variables) expect(v).not.toMatch(/[\r\n\t]|\s{2,}/);
  });

  it('deliberately carries no weight: which weight bills is the open question Q-06, and a summary has no room for the caveat', () => {
    const r = renderPreAlertTemplate(doc, { kind: 'document' });
    expect(JSON.stringify(r.variables)).not.toMatch(/kg|weight/i);
    expect(PRE_ALERT_SUMMARY_TEMPLATE.body).not.toMatch(/kg|weight/i);
    expect(r.preview.body).not.toMatch(/kg|weight/i);
  });

  it('keeps the preview identical to the template with these variables in, and its subject the email\'s', () => {
    for (const audience of [{ kind: 'document' }, { kind: 'destination_agent' }, { kind: 'customer', customerId: C1 }] as const) {
      const r = renderPreAlertTemplate(doc, audience);
      expect(r.preview.body).toBe(renderTemplatePreview(PRE_ALERT_SUMMARY_TEMPLATE, r.variables));
      expect(r.preview.subject).toBe(renderPreAlert(doc, audience).subject);
      expect(r.preview.body).not.toMatch(/\{\{|\}\}/);
    }
  });

  it('leaves the email renderer exactly as it was: still the full document, per audience', () => {
    const email = renderPreAlert(doc, { kind: 'customer', customerId: C1 });
    expect(email.body).toContain('SHIPMENT 1 of 2');
    expect(email.body).toContain('open customer decision and is not asserted');
  });
});
