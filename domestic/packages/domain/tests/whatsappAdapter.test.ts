/**
 * WhatsApp channel · the Cloud API adapter, per-tenant credentials, and the send pass.
 * Pure: no database and no network. Where the claim is "nothing is sent", the test makes `fetch`
 * throw if it is ever touched, rather than trusting that it was not.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  WhatsAppCloudAdapter, whatsAppCredentialsFromEnv, adaptersFromEnv, AdapterNotWiredError,
  DemoSink, InAppSink, ResendAdapter, WHATSAPP_GRAPH_API_VERSION,
  type WhatsAppMessage, type WhatsAppCredentials, type AdapterSet, type OutboundMessage,
} from '../src/notificationAdapters.js';
import { PRE_ALERT_SUMMARY_TEMPLATE } from '../src/whatsappTemplates.js';
import { sendPass } from '../src/outboxProcessor.js';

const ACC_A = '11111111-1111-4111-8111-111111111111';   // Lovisa-shaped: has credentials
const ACC_B = '22222222-2222-4222-8222-222222222222';   // Broekman-shaped: has none yet
const FULL: WhatsAppCredentials = { accessToken: 'EAAJB-secret-token-do-not-print', phoneNumberId: '106540352242922', businessAccountId: '102290129340398' };
const SAMPLES = PRE_ALERT_SUMMARY_TEMPLATE.variables.map((v) => v.example);

const message = (over: Partial<WhatsAppMessage> = {}): WhatsAppMessage => ({
  channel: 'whatsapp', dispatchId: 'd-1', accountId: ACC_A, to: '919800000010', toName: 'Priya Natarajan',
  templateName: 'pre_alert_summary', languageCode: 'en', variables: SAMPLES,
  preview: { subject: 'Pre-alert · MAWB 098-44556677', body: 'preview text that is never sent' }, ...over,
});

afterEach(() => { vi.unstubAllGlobals(); });
/** Any use of fetch is a test failure: this build has no transport. */
const forbidFetch = () => {
  const spy = vi.fn(() => { throw new Error('fetch was called: this build must not send'); });
  vi.stubGlobal('fetch', spy);
  return spy;
};

describe('WhatsAppCloudAdapter.buildRequest · the Cloud API payload', () => {
  const adapter = new WhatsAppCloudAdapter(() => ({}));

  it('is the documented template-message request: endpoint, fields, ordered body parameters', () => {
    expect(adapter.buildRequest(message(), '106540352242922', 'v25.0')).toEqual({
      method: 'POST',
      url: 'https://graph.facebook.com/v25.0/106540352242922/messages',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '919800000010',
        type: 'template',
        template: {
          name: 'pre_alert_summary',
          language: { policy: 'deterministic', code: 'en' },
          components: [{
            type: 'body',
            parameters: SAMPLES.map((text) => ({ type: 'text', text })),
          }],
        },
        biz_opaque_callback_data: 'dispatch/d-1',
      },
    });
  });

  it('keeps the variables in order, one text parameter per placeholder', () => {
    const params = adapter.buildRequest(message(), '1').body.template.components![0]!.parameters;
    expect(params.map((p) => p.text)).toEqual(SAMPLES);
    expect(params.every((p) => p.type === 'text')).toBe(true);
  });

  it('uses the pinned default API version when the tenant names none', () => {
    expect(adapter.buildRequest(message(), '1').url).toBe(`https://graph.facebook.com/${WHATSAPP_GRAPH_API_VERSION}/1/messages`);
  });

  it('carries no secret and no preview: the token is added at send time, and the preview is for people', () => {
    const wire = JSON.stringify(adapter.buildRequest(message(), '106540352242922'));
    expect(wire).not.toMatch(/bearer|authorization|accesstoken|EAAJB/i);
    expect(wire).not.toContain('preview text that is never sent');
    expect(wire).not.toContain('Priya');               // the recipient's name is not part of the request
  });

  it('echoes the dispatch id back on receipts, so a delivery status can find its row', () => {
    expect(adapter.buildRequest(message({ dispatchId: 'abc-123' }), '1').body.biz_opaque_callback_data).toBe('dispatch/abc-123');
  });

  describe('refuses a message the API would refuse, as a FAILURE (a defect), not as a closed channel', () => {
    const refuse = (m: WhatsAppMessage, pattern: RegExp, id = '106540352242922', version?: string) => {
      let caught: unknown;
      try { adapter.buildRequest(m, id, version); } catch (e) { caught = e; }
      expect(caught, 'it must throw').toBeInstanceOf(Error);
      expect(caught).not.toBeInstanceOf(AdapterNotWiredError);
      expect((caught as Error).message).toMatch(pattern);
    };
    it('the wrong number of variables (Meta error 132000)', () => {
      refuse(message({ variables: SAMPLES.slice(0, 8) }), /takes 9 variables, got 8/);
      refuse(message({ variables: [...SAMPLES, 'extra'] }), /takes 9 variables, got 10/);
    });
    it('a variable with a line break, a tab, a run of spaces, or nothing in it', () => {
      for (const bad of ['two\nlines', 'tab\there', 'wide   gap', '', ' padded ']) {
        refuse(message({ variables: SAMPLES.map((v, i) => (i === 3 ? bad : v)) }), /\{\{4\}\} \(origin\) is not a clean single line/);
      }
    });
    it('a template that is not in the catalogue, or not in that language', () => {
      refuse(message({ templateName: 'made_up' }), /not in the catalogue/);
      refuse(message({ languageCode: 'ta' }), /not in the catalogue/);
    });
    it('a recipient that is not an international number in digits', () => {
      for (const to of ['+919800000010', '9800000010x', '12345', '', '0919800000010']) refuse(message({ to }), /not an international number/);
    });
    it('a phone number id or API version that is not what Meta issues', () => {
      refuse(message(), /numeric id/, '10654/../x');
      refuse(message(), /not of the form v25\.0/, '1', 'latest');
    });
  });
});

describe('WhatsAppCloudAdapter.send · nothing is sent, and the reason is specific', () => {
  it('throws AdapterNotWiredError, naming all three credentials, when the tenant has none', async () => {
    const spy = forbidFetch();
    const a = new WhatsAppCloudAdapter(() => ({}));
    await expect(a.send(message())).rejects.toBeInstanceOf(AdapterNotWiredError);
    await expect(a.send(message())).rejects.toMatchObject({
      message: expect.stringMatching(/access token \(accessToken\).*phone number id \(phoneNumberId\).*business account id \(businessAccountId\)/),
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    ['accessToken', 'access token'],
    ['phoneNumberId', 'phone number id'],
    ['businessAccountId', 'business account id'],
  ] as const)('names exactly the %s when that one alone is missing', async (key, label) => {
    const creds = { ...FULL, [key]: undefined } as WhatsAppCredentials;
    const err = await new WhatsAppCloudAdapter(() => creds).send(message()).then(() => null, (e: unknown) => e as Error);
    expect(err).toBeInstanceOf(AdapterNotWiredError);
    expect(err!.message).toContain(`missing the ${label} (${key})`);
    for (const other of ['access token', 'phone number id', 'business account id'].filter((l) => l !== label)) {
      expect(err!.message, `${other} is present, so it must not be reported`).not.toContain(other);
    }
  });

  it('treats a blank credential as missing', async () => {
    const err = await new WhatsAppCloudAdapter(() => ({ ...FULL, accessToken: '' })).send(message()).then(() => null, (e: unknown) => e as Error);
    expect(err).toBeInstanceOf(AdapterNotWiredError);
    expect(err!.message).toContain('access token (accessToken)');
  });

  it('never puts the access token in a message, even when it is the only thing present', async () => {
    const err = await new WhatsAppCloudAdapter(() => ({ accessToken: FULL.accessToken })).send(message()).then(() => null, (e: unknown) => e as Error);
    expect(err!.message).not.toContain(FULL.accessToken!);
    expect(err!.message).not.toContain('EAAJB');
  });

  it('reads credentials PER TENANT: the resolver is asked for each message\'s own account, and one tenant\'s do not serve another', async () => {
    const asked: string[] = [];
    const a = new WhatsAppCloudAdapter((accountId) => { asked.push(accountId); return accountId === ACC_A ? FULL : {}; });
    const forA = await a.send(message({ accountId: ACC_A })).then(() => null, (e: unknown) => e as Error);
    const forB = await a.send(message({ accountId: ACC_B })).then(() => null, (e: unknown) => e as Error);
    expect(asked).toEqual([ACC_A, ACC_B]);
    expect(forA!.message, 'A is past the credential check').toContain('no Cloud API transport');
    expect(forB!.message, 'B is not').toContain(`account ${ACC_B} has no complete WhatsApp credentials`);
  });

  it('accepts an asynchronous resolver, which is what real per-tenant storage will be', async () => {
    const a = new WhatsAppCloudAdapter(async () => FULL);
    await expect(a.send(message())).rejects.toMatchObject({ message: expect.stringContaining('no Cloud API transport') });
  });

  it('with COMPLETE credentials and a valid message it still sends nothing: it holds, and never touches fetch', async () => {
    const spy = forbidFetch();
    const a = new WhatsAppCloudAdapter(() => FULL);
    const err = await a.send(message()).then(() => null, (e: unknown) => e as Error);
    expect(err).toBeInstanceOf(AdapterNotWiredError);
    expect(err!.message).toMatch(/no Cloud API transport/);
    expect(err!.message).toMatch(/Meta-approved template.*opt-in.*webhook/);
    expect(err!.message).toMatch(/Nothing was sent\.$/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('with complete credentials and a MALFORMED message it fails, because a defect is not a closed channel', async () => {
    const err = await new WhatsAppCloudAdapter(() => FULL).send(message({ variables: ['too', 'few'] })).then(() => null, (e: unknown) => e as Error);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(AdapterNotWiredError);
    expect(err!.message).toMatch(/takes 9 variables/);
  });

  it('has no network code at all: the class source never mentions fetch or an HTTP client', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/notificationAdapters.ts', import.meta.url), 'utf8');
    const cls = src.slice(src.indexOf('export class WhatsAppCloudAdapter'), src.indexOf('/** One adapter per channel.'));
    expect(cls.length).toBeGreaterThan(500);                       // it found the class and not an empty slice
    expect(cls).not.toMatch(/\bfetch\b|XMLHttpRequest|node:https?|undici|axios|http\.request/);
  });
});

describe('whatsAppCredentialsFromEnv · per-tenant, keyed by account id', () => {
  const env = (v: string | undefined) => ({ WHATSAPP_TENANT_CREDENTIALS: v }) as NodeJS.ProcessEnv;
  const entry = (n: string): WhatsAppCredentials => ({ accessToken: `tok-${n}`, phoneNumberId: `${n}00`, businessAccountId: `${n}99` });

  it('gives nobody anything when the variable is unset', async () => {
    expect(await whatsAppCredentialsFromEnv(env(undefined))(ACC_A)).toEqual({});
    expect(await whatsAppCredentialsFromEnv(env(''))(ACC_A)).toEqual({});
  });

  it('serves each tenant its own credentials and an unknown tenant NOTHING (no fallback to another\'s)', async () => {
    const r = whatsAppCredentialsFromEnv(env(JSON.stringify({ [ACC_A]: entry('1'), [ACC_B]: { ...entry('2'), apiVersion: 'v24.0' } })));
    expect(await r(ACC_A)).toMatchObject({ accessToken: 'tok-1', phoneNumberId: '100', businessAccountId: '199' });
    expect(await r(ACC_B)).toMatchObject({ accessToken: 'tok-2', phoneNumberId: '200', apiVersion: 'v24.0' });
    expect(await r('33333333-3333-4333-8333-333333333333')).toEqual({});
  });

  it('treats a blank or non-string field as missing', async () => {
    const r = whatsAppCredentialsFromEnv(env(JSON.stringify({ [ACC_A]: { accessToken: '   ', phoneNumberId: 12345, businessAccountId: 'ok' } })));
    expect(await r(ACC_A)).toEqual({ accessToken: undefined, phoneNumberId: undefined, businessAccountId: 'ok', apiVersion: undefined });
  });

  it('reports invalid JSON as "not wired", naming the variable and never quoting it (it holds tokens)', () => {
    const r = whatsAppCredentialsFromEnv(env('{"accessToken": "EAAJB-secret"  oops'));
    let caught: Error | undefined;
    try { r(ACC_A); } catch (e) { caught = e as Error; }
    expect(caught).toBeInstanceOf(AdapterNotWiredError);
    expect(caught!.message).toContain('WHATSAPP_TENANT_CREDENTIALS');
    expect(caught!.message).not.toContain('EAAJB');
  });

  it('refuses a value that is JSON but not an object keyed by account', () => {
    for (const bad of ['[]', '"x"', '42', 'null']) {
      expect(() => whatsAppCredentialsFromEnv(env(bad))(ACC_A), bad).toThrow(AdapterNotWiredError);
    }
  });

  it('re-reads when the variable changes, so a rotated token is picked up without a restart', async () => {
    const e = env(JSON.stringify({ [ACC_A]: entry('1') }));
    const r = whatsAppCredentialsFromEnv(e);
    expect((await r(ACC_A)).accessToken).toBe('tok-1');
    e.WHATSAPP_TENANT_CREDENTIALS = JSON.stringify({ [ACC_A]: entry('7') });
    expect((await r(ACC_A)).accessToken).toBe('tok-7');
  });
});

describe('adaptersFromEnv · WhatsApp is wired, and wired to hold', () => {
  it('always installs the Cloud adapter for WhatsApp, never a demo sink', () => {
    expect(adaptersFromEnv({} as NodeJS.ProcessEnv).whatsapp).toBeInstanceOf(WhatsAppCloudAdapter);
    expect(adaptersFromEnv({} as NodeJS.ProcessEnv).whatsapp.provider).toBe('whatsapp_cloud');
    expect(adaptersFromEnv({ NOTIFY_EMAIL_ADAPTER: 'resend' } as NodeJS.ProcessEnv).whatsapp.provider).toBe('whatsapp_cloud');
  });
  it('leaves the other two channels as they were', () => {
    const set = adaptersFromEnv({} as NodeJS.ProcessEnv);
    expect(set.email).toBeInstanceOf(DemoSink);
    expect(set.in_app).toBeInstanceOf(InAppSink);
    expect(adaptersFromEnv({ NOTIFY_EMAIL_ADAPTER: 'resend' } as NodeJS.ProcessEnv).email).toBeInstanceOf(ResendAdapter);
  });
  it('with no environment at all, a WhatsApp send is held, and with a credentialed tenant it is still held', async () => {
    const spy = forbidFetch();
    await expect(adaptersFromEnv({} as NodeJS.ProcessEnv).whatsapp.send(message())).rejects.toBeInstanceOf(AdapterNotWiredError);
    const wired = adaptersFromEnv({ WHATSAPP_TENANT_CREDENTIALS: JSON.stringify({ [ACC_A]: FULL }) } as NodeJS.ProcessEnv);
    await expect(wired.whatsapp.send(message())).rejects.toMatchObject({ name: 'AdapterNotWiredError' });
    expect(spy).not.toHaveBeenCalled();
  });
});

/* ───────────────────────────── the send pass ───────────────────────────── */

describe('send pass · a WhatsApp dispatch is HELD, never failed, never sent by another channel\'s sink', () => {
  type Issued = Array<{ sql: string; params: unknown[] }>;
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'd-wa', account_id: ACC_A, channel: 'whatsapp', recipient: '919800000010', recipient_name: 'Priya Natarajan',
    rendered_subject: 'Pre-alert · MAWB 098-44556677', rendered_body: 'preview',
    template_name: 'pre_alert_summary', template_language: 'en', template_variables: SAMPLES, ...over,
  });
  const emailRow = (over: Record<string, unknown> = {}) => ({
    id: 'd-em', account_id: ACC_A, channel: 'email', recipient: 'ops@broekman.example', recipient_name: 'Ops',
    rendered_subject: 's', rendered_body: 'b', template_name: null, template_language: null, template_variables: null, ...over,
  });
  /** A fake transaction: serves `rows` for a SELECT (the window and the lock probe alike), answers an UPDATE ... returning id with the row it changed (TRZ-202: the pass reads that), and records every statement it is given. */
  const fakeTx = (rows: object[], issued: Issued) => (async (fn: any) =>
    fn(async (sql: string, params: unknown[]) => {
      issued.push({ sql: sql.trim(), params });
      return { rows: /\breturning\b/.test(sql) ? [{ id: params[0] }] : sql.includes('select') ? rows : [] };
    })) as any;
  const summary = () => ({ passes: 0, claimed: 0, processed: 0, deadLettered: 0, unrouted: 0, preAlertsCreated: 0,
    dispatchesCreated: 0, skippedCreated: 0, sent: 0, failed: 0, held: 0, heldReasons: [] as string[], unclaimed: 0, preAlertSentEmitted: 0, errors: [] });
  const writes = (issued: Issued) => issued.filter((i) => i.sql.startsWith('update public.notification_dispatches'));
  const recording = (provider: string) => {
    const seen: OutboundMessage[] = [];
    return { seen, adapter: { provider, send: async (m: OutboundMessage) => { seen.push(m); return { provider, providerMessageId: `${provider}-1`, acceptedAt: new Date(0) }; } } };
  };

  it('holds it: counted as held, not failed, not sent, no attempt burnt, and the row is never written', async () => {
    const issued: Issued = []; const s = summary();
    const attempted = await sendPass(fakeTx([row()], issued), adaptersFromEnv({} as NodeJS.ProcessEnv), 5, s as any);
    expect(s.held).toBe(1);
    expect(s.failed).toBe(0);
    expect(s.sent).toBe(0);
    expect(attempted, 'a held row is not progress').toBe(0);
    expect(writes(issued), 'attempts stays 0 and status stays queued because nothing was written').toEqual([]);
  });

  it('says why, in the adapter\'s own words and without a secret', async () => {
    const s = summary();
    await sendPass(fakeTx([row()], []), adaptersFromEnv({} as NodeJS.ProcessEnv), 5, s as any);
    expect(s.heldReasons).toHaveLength(1);
    expect(s.heldReasons[0]).toContain(`account ${ACC_A} has no complete WhatsApp credentials`);
    expect(s.heldReasons[0]).toMatch(/Nothing was sent\.$/);
  });

  it('holds it even for a tenant with full credentials, because the transport is not in this build', async () => {
    const spy = forbidFetch();
    const s = summary();
    const set = adaptersFromEnv({ WHATSAPP_TENANT_CREDENTIALS: JSON.stringify({ [ACC_A]: FULL }) } as NodeJS.ProcessEnv);
    await sendPass(fakeTx([row()], []), set, 5, s as any);
    expect([s.held, s.failed, s.sent]).toEqual([1, 0, 0]);
    expect(s.heldReasons[0]).toMatch(/no Cloud API transport/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('NEVER hands it to the in-app sink (the old fall-through would have recorded it as SENT)', async () => {
    const inApp = recording('in_app'); const email = recording('demo_sink');
    const issued: Issued = []; const s = summary();
    const set = { email: email.adapter, in_app: inApp.adapter, whatsapp: new WhatsAppCloudAdapter(() => ({})) } as unknown as AdapterSet;
    await sendPass(fakeTx([row()], issued), set, 5, s as any);
    expect(inApp.seen, 'the in-app sink was handed a WhatsApp message').toEqual([]);
    expect(email.seen).toEqual([]);
    expect(s.sent).toBe(0);
    expect(writes(issued).some((w) => w.sql.includes("status='sent'"))).toBe(false);
  });

  it('does not let a held channel stop the others: email and in-app still send beside it', async () => {
    const issued: Issued = []; const s = summary();
    const set = adaptersFromEnv({} as NodeJS.ProcessEnv);
    const attempted = await sendPass(fakeTx([emailRow(), row(), emailRow({ id: 'd-in', channel: 'in_app', recipient: 'contact:1' })], issued), set, 5, s as any);
    expect([s.sent, s.held, s.failed]).toEqual([2, 1, 0]);
    expect(attempted).toBe(2);
    expect(writes(issued).map((w) => w.params[0]).sort()).toEqual(['d-em', 'd-in']);   // d-wa was never written
  });

  it('counts a held dispatch ONCE however many passes see it, and never as progress', async () => {
    const held = new Set<string>(); const s = summary(); const set = adaptersFromEnv({} as NodeJS.ProcessEnv);
    for (let pass = 0; pass < 3; pass++) {
      expect(await sendPass(fakeTx([row()], []), set, 5, s as any, 200, held)).toBe(0);
    }
    expect(s.held).toBe(1);
    expect(s.heldReasons).toHaveLength(1);
  });

  it('treats an adapter set with no WhatsApp entry as not wired (held), not as a crash', async () => {
    const s = summary();
    const legacy = { email: new DemoSink(), in_app: new InAppSink() } as unknown as AdapterSet;   // a caller built before the channel existed
    await sendPass(fakeTx([row()], []), legacy, 5, s as any);
    expect([s.held, s.failed]).toEqual([1, 0]);
    expect(s.heldReasons[0]).toContain('no adapter is registered for this channel');
  });

  it('FAILS a channel this build has never heard of, rather than routing it to some default sink', async () => {
    const inApp = recording('in_app'); const issued: Issued = []; const s = summary();
    const set = { email: new DemoSink(), in_app: inApp.adapter, whatsapp: new WhatsAppCloudAdapter(() => ({})) } as unknown as AdapterSet;
    await sendPass(fakeTx([emailRow({ id: 'd-sms', channel: 'sms' })], issued), set, 5, s as any);
    expect([s.failed, s.sent, s.held]).toEqual([1, 0, 0]);
    expect(inApp.seen).toEqual([]);
    const w = writes(issued);
    expect(w).toHaveLength(1);
    expect(w[0]!.sql).toContain("status='failed'");
    expect(String(w[0]!.params[1])).toContain('"sms"');
  });

  it('FAILS a WhatsApp row that somehow has no template: that is a defect, not a closed channel', async () => {
    const issued: Issued = []; const s = summary();
    await sendPass(fakeTx([row({ template_name: null, template_language: null, template_variables: null })], issued), adaptersFromEnv({} as NodeJS.ProcessEnv), 5, s as any);
    expect([s.failed, s.held]).toEqual([1, 0]);
    expect(writes(issued)[0]!.sql).toContain("status='failed'");
  });

  it('hands a WORKING WhatsApp adapter the template, the language, the ordered variables and the preview from the row', async () => {
    const wa = recording('whatsapp_cloud'); const issued: Issued = []; const s = summary();
    const set = { email: new DemoSink(), in_app: new InAppSink(), whatsapp: wa.adapter } as unknown as AdapterSet;
    await sendPass(fakeTx([row()], issued), set, 5, s as any);
    expect(wa.seen).toEqual([{
      dispatchId: 'd-wa', accountId: ACC_A, to: '919800000010', toName: 'Priya Natarajan', channel: 'whatsapp',
      templateName: 'pre_alert_summary', languageCode: 'en', variables: SAMPLES,
      preview: { subject: 'Pre-alert · MAWB 098-44556677', body: 'preview' },
    }]);
    expect(s.sent).toBe(1);
    expect(writes(issued)[0]!.params).toEqual(['d-wa', '1970-01-01T00:00:00.000Z', 'whatsapp_cloud', 'whatsapp_cloud-1']);
  });

  it('a real WhatsApp delivery failure DOES fail the row, burns an attempt and records the provider', async () => {
    const issued: Issued = []; const s = summary();
    const broken = { provider: 'whatsapp_cloud', send: async () => { throw new Error('131026 message undeliverable'); } };
    const set = { email: new DemoSink(), in_app: new InAppSink(), whatsapp: broken } as unknown as AdapterSet;
    await sendPass(fakeTx([row()], issued), set, 5, s as any);
    expect([s.failed, s.held, s.sent]).toEqual([1, 0, 0]);
    expect(writes(issued)[0]!.sql).toContain("attempts=attempts+1");
    expect(writes(issued)[0]!.params).toEqual(['d-wa', '131026 message undeliverable', 'whatsapp_cloud']);
  });

  it('looks at each channel\'s oldest rows separately, so a stuck channel cannot fill the window and starve the rest', async () => {
    const issued: Issued = []; const s = summary();
    await sendPass(fakeTx([], issued), adaptersFromEnv({} as NodeJS.ProcessEnv), 5, s as any, 2);
    const q = issued.find((i) => i.sql.includes('select'))!;
    expect(q.sql).toMatch(/row_number\(\) over \(partition by d\.channel order by d\.created_at/);
    expect(q.sql).toMatch(/where rn <= \$2/);
    expect(q.sql).not.toMatch(/\blimit 200\b/);
    expect(q.params).toEqual([5, 2]);                                // max attempts, then the per-channel window
    expect(q.sql).toMatch(/template_name, template_language, template_variables/);
  });
});
