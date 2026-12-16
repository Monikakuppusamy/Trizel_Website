/**
 * SVC-02 · outbound adapters behind one interface (AT-SVC-008 shape).
 *
 * NOTHING in this build sends anything to anyone. The DemoSink records the attempt (the dispatch
 * row is updated by the processor); the InAppSink treats the dispatch row itself as the in-app
 * notification (the portal reads notification_dispatches); the ResendAdapter is the typed
 * production shape and throws AdapterNotWiredError until the founder-gated pieces exist
 * (RESEND_API_KEY + a verified sending domain, AT-DEV-003 · docs/external-services-register.md).
 *
 * The WhatsAppCloudAdapter keeps that promise more strictly than Resend does. ResendAdapter carries
 * its HTTP call and stays inert only because nothing sets its key. The WhatsApp adapter carries NO
 * transport: with complete credentials it still only builds and validates the Cloud API request and
 * then stops. The first live WhatsApp message needs three things this build does not have (a
 * Meta-approved template, the recipient's opt-in on record, and the webhook receiver for delivery
 * receipts), and a credential alone must not be able to start messaging customers' phones.
 *
 * A channel that is not open yet HOLDS, it does not fail: every "not open" condition below throws
 * AdapterNotWiredError, which the processor counts as `held` and writes nothing for.
 */
import { findWhatsAppTemplate, sanitiseTemplateVariable } from './whatsappTemplates';

interface OutboundBase {
  readonly dispatchId: string;
  readonly accountId: string;
  readonly to: string;
  readonly toName?: string | null;
}
/** Email and in-app carry text: a subject and a body. */
export interface TextMessage extends OutboundBase {
  readonly channel: 'email' | 'in_app';
  readonly subject: string;
  readonly body: string;
}
/**
 * WhatsApp carries a template, not text. A business-initiated message must be an approved template
 * (name, language, ordered variables); see whatsappTemplates.ts. `preview` is the same message as a
 * person would read it, kept for the screens and the manual-paste fallback. It is never sent.
 */
export interface WhatsAppMessage extends OutboundBase {
  readonly channel: 'whatsapp';
  readonly templateName: string;
  readonly languageCode: string;
  readonly variables: readonly string[];
  readonly preview: { readonly subject: string; readonly body: string };
}
/** Discriminated on `channel`: narrowing it narrows the rest. */
export type OutboundMessage = TextMessage | WhatsAppMessage;

export interface SendResult {
  readonly provider: string;
  readonly providerMessageId: string | null;
  readonly acceptedAt: Date;
}
export interface NotificationAdapter<M extends OutboundMessage = OutboundMessage> {
  readonly provider: string;
  send(message: M): Promise<SendResult>;
}

export class AdapterNotWiredError extends Error {
  constructor(provider: string, reason: string) {
    super(`${provider} adapter is not wired: ${reason} Nothing was sent.`);
    this.name = 'AdapterNotWiredError';
  }
}

/** Demo sink: accepts everything, sends nothing, remembers what it was handed. */
export class DemoSink implements NotificationAdapter {
  readonly provider = 'demo_sink';
  readonly sent: OutboundMessage[] = [];
  async send(message: OutboundMessage): Promise<SendResult> {
    this.sent.push(message);
    return { provider: this.provider, providerMessageId: `demo-${message.dispatchId}`, acceptedAt: new Date() };
  }
}

/** In-app channel: the notification_dispatches row IS the notification; "sending" is accepting it. */
export class InAppSink implements NotificationAdapter<TextMessage> {
  readonly provider = 'in_app';
  async send(message: TextMessage): Promise<SendResult> {
    return { provider: this.provider, providerMessageId: `inapp-${message.dispatchId}`, acceptedAt: new Date() };
  }
}

/** The typed Resend request this adapter would POST (docs/external-services-register.md row Resend). */
export interface ResendEmailRequest {
  readonly from: string;
  readonly to: readonly string[];
  readonly subject: string;
  readonly text: string;
  readonly headers: { readonly 'Idempotency-Key': string };
}

/**
 * Production email adapter, Resend (the provider of record, docs/06 §5.1). A stub by design:
 * it throws unless BOTH RESEND_API_KEY and RESEND_FROM (an address on the verified sending
 * domain, AT-DEV-003 · BLOCKED) are present, and no session of this build sets them.
 */
export class ResendAdapter implements NotificationAdapter<TextMessage> {
  readonly provider = 'resend';
  readonly #apiKey: string | undefined;
  readonly #from: string | undefined;
  constructor(env: { RESEND_API_KEY?: string | undefined; RESEND_FROM?: string | undefined } = process.env) {
    this.#apiKey = env.RESEND_API_KEY;
    this.#from = env.RESEND_FROM;
  }
  /** Pure and unit-testable: the exact request a wired adapter would POST to api.resend.com/emails. */
  buildRequest(message: TextMessage, from: string): ResendEmailRequest {
    return {
      from,
      to: [message.toName ? `${message.toName} <${message.to}>` : message.to],
      subject: message.subject,
      text: message.body,
      headers: { 'Idempotency-Key': `dispatch/${message.dispatchId}` },
    };
  }
  async send(message: TextMessage): Promise<SendResult> {
    if (!this.#apiKey) throw new AdapterNotWiredError(this.provider, 'RESEND_API_KEY is not set (email dispatch waits on AT-DEV-003 domain verification).');
    if (!this.#from) throw new AdapterNotWiredError(this.provider, 'RESEND_FROM is not set: a sender on the VERIFIED domain is required (AT-DEV-003).');
    const request = this.buildRequest(message, this.#from);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.#apiKey}`, 'content-type': 'application/json', ...request.headers },
      body: JSON.stringify({ from: request.from, to: request.to, subject: request.subject, text: request.text }),
    });
    if (!res.ok) throw new Error(`resend refused the send: HTTP ${res.status} ${await res.text().then((t) => t.slice(0, 200)).catch(() => '')}`);
    const j = (await res.json()) as { id?: string };
    return { provider: this.provider, providerMessageId: j.id ?? null, acceptedAt: new Date() };
  }
}

/* ───────────────────────────────── WhatsApp (Meta Cloud API) ───────────────────────────────── */

/**
 * One tenant's WhatsApp Business credentials. Per tenant, never global: Lovisa is live and Broekman
 * becomes the second tenant, and each owns its own WhatsApp Business Account, its own sending
 * number and its own approved templates. One shared credential would send one tenant's customers'
 * messages from another tenant's number.
 */
export interface WhatsAppCredentials {
  /** The system-user access token. A secret: it is never logged, never in an error message. */
  readonly accessToken?: string | undefined;
  /** The id of the sending number (the path segment of the messages endpoint). Not the phone number. */
  readonly phoneNumberId?: string | undefined;
  /** The WhatsApp Business Account that owns the templates and receives the receipts. */
  readonly businessAccountId?: string | undefined;
  /** Graph API version for this tenant, e.g. v25.0. Defaults to WHATSAPP_GRAPH_API_VERSION. */
  readonly apiVersion?: string | undefined;
}
/** The tenant is an explicit argument: there is no way to ask for "the" credentials. */
export type WhatsAppCredentialResolver = (accountId: string) => WhatsAppCredentials | Promise<WhatsAppCredentials>;

/**
 * Graph API version used when a tenant does not name one. Meta's current documentation shows v23.0
 * to v25.0 in its examples and keeps a version alive for about two years. Review this before the
 * first live send; it is a default, not a decision.
 */
export const WHATSAPP_GRAPH_API_VERSION = 'v25.0';

/**
 * Reads credentials from WHATSAPP_TENANT_CREDENTIALS, a JSON object keyed by ACCOUNT id:
 *
 *   {"<account uuid>": {"accessToken": "...", "phoneNumberId": "...", "businessAccountId": "...", "apiVersion": "v25.0"}}
 *
 * An account with no entry has no credentials, which is the point of keying it: nothing falls back
 * to another tenant's. A value that is not valid JSON is reported as "not wired", naming the variable
 * and never quoting it, because it holds tokens.
 *
 * TODO(whatsapp-credentials): this reads the environment only because per-tenant credential storage
 * does not exist yet. What the real one needs, for whoever builds it:
 *   1. A table keyed by account_id holding the four fields, the token encrypted at rest (Vault or
 *      pgsodium) and NO select grant for `authenticated`. The processor runs as an authenticated
 *      session with RLS in force and never as service-role, so the token has to reach the sender
 *      through a narrow definer function that first checks the caller holds notifications.dispatch
 *      on that account, or the send has to move to a trusted worker. That is a design decision with
 *      a security dimension. Take it deliberately; do not drift into it.
 *   2. Rotation and a visible expiry or revocation check.
 *   3. The webhook gateway must map a receipt's business account id back to the tenant, which is why
 *      businessAccountId is required here even though a send itself only needs the phone number id.
 */
export function whatsAppCredentialsFromEnv(env: NodeJS.ProcessEnv = process.env): WhatsAppCredentialResolver {
  let cache: { raw: string; byAccount: Record<string, WhatsAppCredentials> } | undefined;
  const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);
  return (accountId) => {
    const raw = env.WHATSAPP_TENANT_CREDENTIALS;
    if (!raw) return {};
    if (cache?.raw !== raw) {
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch {
        throw new AdapterNotWiredError('whatsapp_cloud', 'WHATSAPP_TENANT_CREDENTIALS is not valid JSON, so no tenant has credentials (it must map account ids to credential objects).');
      }
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new AdapterNotWiredError('whatsapp_cloud', 'WHATSAPP_TENANT_CREDENTIALS must be a JSON object keyed by account id, so no tenant has credentials.');
      }
      const byAccount: Record<string, WhatsAppCredentials> = {};
      for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
        const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
        byAccount[id] = {
          accessToken: text(e.accessToken), phoneNumberId: text(e.phoneNumberId),
          businessAccountId: text(e.businessAccountId), apiVersion: text(e.apiVersion),
        };
      }
      cache = { raw, byAccount };
    }
    return cache.byAccount[accountId] ?? {};
  };
}

/** One content parameter of a template body. */
export interface WhatsAppTemplateParameter { readonly type: 'text'; readonly text: string }

/** The JSON body of POST /{version}/{phone-number-id}/messages for a template message. */
export interface WhatsAppTemplateRequestBody {
  readonly messaging_product: 'whatsapp';
  readonly recipient_type: 'individual';
  /** International digits, no "+". */
  readonly to: string;
  readonly type: 'template';
  readonly template: {
    readonly name: string;
    readonly language: { readonly policy: 'deterministic'; readonly code: string };
    /** Omitted for a template with no placeholders. */
    readonly components?: ReadonlyArray<{ readonly type: 'body'; readonly parameters: readonly WhatsAppTemplateParameter[] }>;
  };
  /** Echoed back on the delivery-status webhook, which is how a receipt finds its dispatch row. */
  readonly biz_opaque_callback_data: string;
}
/** What a wired adapter would POST. The Authorization header is deliberately absent: it is added at send time, so a logged request never holds the token. */
export interface WhatsAppCloudRequest {
  readonly method: 'POST';
  readonly url: string;
  readonly body: WhatsAppTemplateRequestBody;
}

/**
 * The Meta WhatsApp Cloud API adapter. Targets template messages only, because that is the only
 * kind a business may start a conversation with. See the file header for why it sends nothing.
 *
 * Cloud API calls have no idempotency key (Resend's has one). When a transport is added, a send
 * whose outcome is unknown (timeout after the request left) must NOT be retried blindly: the
 * dispatch row's status and its unique dedupe_key are the only protection against a double message.
 */
export class WhatsAppCloudAdapter implements NotificationAdapter<WhatsAppMessage> {
  readonly provider = 'whatsapp_cloud';
  readonly #credentials: WhatsAppCredentialResolver;
  constructor(credentials: WhatsAppCredentialResolver = whatsAppCredentialsFromEnv()) {
    this.#credentials = credentials;
  }

  /**
   * Pure and unit-testable: the exact request a wired adapter would POST. It refuses a message the
   * API would refuse (wrong placeholder count, a value with a line break, a recipient that is not an
   * international number) with a plain Error. That is a defect in the message and not a closed
   * channel, so it is a failure and not a hold.
   */
  buildRequest(message: WhatsAppMessage, phoneNumberId: string, apiVersion: string = WHATSAPP_GRAPH_API_VERSION): WhatsAppCloudRequest {
    if (!/^[0-9]+$/.test(phoneNumberId)) throw new Error('WhatsApp phoneNumberId must be the numeric id Meta issues for the sending number.');
    if (!/^v[0-9]+\.[0-9]+$/.test(apiVersion)) throw new Error(`WhatsApp Graph API version "${apiVersion}" is not of the form v25.0.`);
    if (!/^[1-9][0-9]{7,14}$/.test(message.to)) throw new Error('WhatsApp recipient is not an international number in digits (country code first, no "+").');
    const template = findWhatsAppTemplate(message.templateName, message.languageCode);
    if (!template) {
      throw new Error(`WhatsApp template ${message.templateName}/${message.languageCode} is not in the catalogue (whatsappTemplates.ts), so it cannot have been submitted for approval.`);
    }
    if (message.variables.length !== template.variables.length) {
      throw new Error(`WhatsApp template ${template.name}/${template.languageCode} takes ${template.variables.length} variables, got ${message.variables.length}.`);
    }
    message.variables.forEach((value, i) => {
      if (value !== sanitiseTemplateVariable(value)) {
        throw new Error(`WhatsApp variable {{${i + 1}}} (${template.variables[i]?.key}) is not a clean single line: the renderer must sanitise it.`);
      }
    });
    const parameters = message.variables.map((text): WhatsAppTemplateParameter => ({ type: 'text', text }));
    return {
      method: 'POST',
      url: `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: message.to,
        type: 'template',
        template: {
          name: message.templateName,
          language: { policy: 'deterministic', code: message.languageCode },
          ...(parameters.length > 0 ? { components: [{ type: 'body' as const, parameters }] } : {}),
        },
        biz_opaque_callback_data: `dispatch/${message.dispatchId}`,
      },
    };
  }

  async send(message: WhatsAppMessage): Promise<SendResult> {
    const credentials = await this.#credentials(message.accountId);
    const labels = { accessToken: 'access token', phoneNumberId: 'phone number id', businessAccountId: 'business account id' } as const;
    const missing = (Object.keys(labels) as Array<keyof typeof labels>).filter((k) => !credentials[k]);
    if (missing.length > 0) {
      throw new AdapterNotWiredError(
        this.provider,
        `account ${message.accountId} has no complete WhatsApp credentials, missing the ${missing.map((k) => `${labels[k]} (${k})`).join(', ')}.`,
      );
    }
    // Everything the call needs is now checked, including that this message is one the API accepts.
    this.buildRequest(message, credentials.phoneNumberId as string, credentials.apiVersion);
    // And here the call itself would go. It is not written: see the file header.
    throw new AdapterNotWiredError(
      this.provider,
      'the credentials are complete and the message is well formed, but this build has no Cloud API transport. The first live send also needs a Meta-approved template for it, the recipient\'s opt-in on record, and the webhook receiver for delivery receipts, none of which exist yet.',
    );
  }
}

/** One adapter per channel. A channel with no entry here cannot be sent on, and the processor holds it. */
export interface AdapterSet {
  readonly email: NotificationAdapter<TextMessage>;
  readonly in_app: NotificationAdapter<TextMessage>;
  readonly whatsapp: NotificationAdapter<WhatsAppMessage>;
}

/**
 * Default wiring: DemoSink for email unless NOTIFY_EMAIL_ADAPTER=resend is set deliberately.
 * WhatsApp is always the Cloud adapter, never a demo: a sink that reported a WhatsApp message as
 * "sent" would be a lie about a channel whose whole difficulty is that nothing may be sent yet. With
 * no credentials it holds, which is the honest state.
 */
export function adaptersFromEnv(env: NodeJS.ProcessEnv = process.env): AdapterSet {
  return {
    email: env.NOTIFY_EMAIL_ADAPTER === 'resend' ? new ResendAdapter(env) : new DemoSink(),
    in_app: new InAppSink(),
    whatsapp: new WhatsAppCloudAdapter(whatsAppCredentialsFromEnv(env)),
  };
}
