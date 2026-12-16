/**
 * TRZ-032 · accepting or resending an invitation never writes the invite token to a log line.
 *
 * The token is a credential. The service logs only the user id and its own name, on the accept path
 * and on each way accepting can fail (invitation not found, a different address, the database
 * refusing). Resending goes through the webhook handler, which used to log the whole invitation row:
 * it now logs the invitation id, for the team, vendor, partner and subcontractor handlers alike.
 * Put the token back into a log context and the cases here fail.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createAccountInvitationsService } from '../../../../../../../../../packages/features/team-accounts/src/server/services/account-invitations.service';

vi.mock('server-only', () => ({}));

const { loggerCalls } = vi.hoisted(() => {
  // The webhook services read these when they are first loaded.
  process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
  process.env.NEXT_PUBLIC_PRODUCT_NAME = 'TestProduct';
  process.env.EMAIL_SENDER = 'noreply@example.com';

  return { loggerCalls: [] as unknown[][] };
});

const sentEmails = vi.hoisted(() => [] as unknown[]);

vi.mock('@kit/email-templates', () => ({
  renderInviteEmail: async (args: { link: string }) => ({
    html: `<a href="${args.link}">join</a>`,
    subject: 'You are invited',
  }),
}));

vi.mock('@kit/mailers', () => ({
  getMailer: async () => ({
    sendEmail: async (email: unknown) => {
      sentEmails.push(email);
    },
  }),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => {
    const record = (...args: unknown[]) => {
      loggerCalls.push(args);
    };

    return { info: record, warn: record, error: record };
  },
}));

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/services/account-invitations-dispatcher.service',
  () => ({
    createAccountInvitationsDispatchService: () => ({}),
  }),
);

type Client = Parameters<typeof createAccountInvitationsService>[0];

const INVITE_TOKEN = 'secret-invite-token-0002';
const INVITEE = 'invitee@example.com';

function adminClient(options: {
  lookup: { data: { email: string } | null; error: unknown };
  rpc?: { data: unknown; error: unknown };
}) {
  const eq = vi.fn(() => ({ single: async () => options.lookup }));
  const rpc = vi
    .fn()
    .mockResolvedValue(options.rpc ?? { data: 'account-id', error: null });

  const client = {
    from: vi.fn(() => ({ select: () => ({ eq }) })),
    rpc,
  };

  return { eq, rpc, client: client as unknown as Client };
}

function accept(client: Client, userEmail = INVITEE) {
  return createAccountInvitationsService({} as Client).acceptInvitationToTeam(
    client,
    { userId: 'user-1', userEmail, inviteToken: INVITE_TOKEN },
  );
}

describe('acceptInvitationToTeam logging', () => {
  beforeEach(() => {
    loggerCalls.length = 0;
  });

  it('logs the user id and name on success, and not the token', async () => {
    const { client, eq } = adminClient({
      lookup: { data: { email: INVITEE }, error: null },
    });

    await expect(accept(client)).resolves.toBe('account-id');

    expect(eq).toHaveBeenCalledWith('invite_token', INVITE_TOKEN);
    expect(loggerCalls.length).toBeGreaterThan(0);
    expect(loggerCalls[0]![0]).toEqual({
      name: 'invitations',
      userId: 'user-1',
    });
    expect(JSON.stringify(loggerCalls)).not.toContain(INVITE_TOKEN);
  });

  it('does not log the token when the invitation cannot be read', async () => {
    const { client } = adminClient({
      lookup: { data: null, error: { message: 'no rows' } },
    });

    await expect(accept(client)).rejects.toThrow(
      'We could not process your invitation',
    );

    expect(loggerCalls.length).toBeGreaterThan(1);
    expect(JSON.stringify(loggerCalls)).not.toContain(INVITE_TOKEN);
  });

  it('does not log the token when the invitation is for a different address', async () => {
    const { client, rpc } = adminClient({
      lookup: { data: { email: INVITEE }, error: null },
    });

    await expect(accept(client, 'someone.else@example.com')).rejects.toThrow(
      'This invitation was sent to a different email address',
    );

    expect(rpc).not.toHaveBeenCalled();
    expect(loggerCalls.length).toBeGreaterThan(1);
    expect(JSON.stringify(loggerCalls)).not.toContain(INVITE_TOKEN);
  });

  it('does not log the token when the database refuses the accept', async () => {
    const { client } = adminClient({
      lookup: { data: { email: INVITEE }, error: null },
      rpc: { data: null, error: { message: 'refused', code: '42501' } },
    });

    await expect(accept(client)).rejects.toThrow(
      'We could not complete your invitation',
    );

    expect(loggerCalls.length).toBeGreaterThan(1);
    expect(JSON.stringify(loggerCalls)).not.toContain(INVITE_TOKEN);
  });
});

const RESEND_TOKEN = 'secret-invite-token-0003';

/** A full invitations row, as the resend path reads it with select('*'). */
const INVITATION_ROW = {
  id: 7,
  email: INVITEE,
  account_id: 'account-1',
  invited_by: 'inviter-1',
  invite_token: RESEND_TOKEN,
  role: 'lsp_driver',
  invitation_type: 'team',
  expires_at: '2030-01-01T00:00:00Z',
};

/** Answers every accounts lookup the handlers make, and every table read of a resend. */
function resendClient(lookup: { data: unknown; error: unknown }) {
  const table = (name: string) => ({
    select: () => ({
      eq: () => ({
        single: async () =>
          name === 'invitations'
            ? { data: INVITATION_ROW, error: null }
            : lookup,
      }),
    }),
  });

  return { from: table } as unknown as Client;
}

describe('resending an invitation', () => {
  beforeEach(() => {
    loggerCalls.length = 0;
    sentEmails.length = 0;
  });

  it('sends the link by email and logs no token, on the whole resend path', async () => {
    const client = resendClient({
      data: { name: 'Inviter', email: 'inviter@example.com' },
      error: null,
    });

    await expect(
      createAccountInvitationsService(client).resendInvitation(client, 7),
    ).resolves.toEqual({ success: true });

    // The link, and so the token, reaches the mailer and nothing else.
    expect(JSON.stringify(sentEmails)).toContain(RESEND_TOKEN);
    expect(loggerCalls.length).toBeGreaterThan(2);
    expect(JSON.stringify(loggerCalls)).not.toContain(RESEND_TOKEN);
  });

  it('logs no token when the inviter cannot be read', async () => {
    const client = resendClient({ data: null, error: { message: 'no rows' } });

    await expect(
      createAccountInvitationsService(client).resendInvitation(client, 7),
    ).rejects.toBeDefined();

    expect(loggerCalls.length).toBeGreaterThan(1);
    expect(JSON.stringify(loggerCalls)).not.toContain(RESEND_TOKEN);
  });

  type Handler = (row: unknown) => Promise<unknown>;

  const failing = () =>
    resendClient({ data: null, error: { message: 'no rows' } });

  const handlers: [string, () => Promise<Handler>][] = [
    [
      'team',
      async () => {
        const m = await import(
          '../../../../../../../../../packages/features/team-accounts/src/server/services/webhooks/account-invitations-webhook.service'
        );
        const svc = m.createAccountInvitationsWebhookService(failing());

        return (row) => svc.handleInvitationWebhook(row as never);
      },
    ],
    [
      'vendor',
      async () => {
        const m = await import(
          '../../../../../../../../../packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service'
        );
        const svc = m.createVendorInvitationsWebhookService(failing());

        return (row) => svc.handleVendorInvitationWebhook(row as never);
      },
    ],
    [
      'partner',
      async () => {
        const m = await import(
          '../../../../../../../../../packages/features/team-accounts/src/server/services/webhooks/partner-invitations-webhook.service'
        );
        const svc = m.createPartnerInvitationsWebhookService(failing());

        return (row) => svc.handlePartnerInvitationWebhook(row as never);
      },
    ],
    [
      'subcontractor',
      async () => {
        const m = await import(
          '../../../../../../../../../packages/features/team-accounts/src/server/services/webhooks/subcontractor-invitations-webhook.service'
        );
        const svc = m.createSubcontractorInvitationsWebhookService(failing());

        return (row) => svc.handleSubcontractorInvitationWebhook(row as never);
      },
    ],
  ];

  it.each(handlers)(
    'the %s webhook handler logs the invitation id, not the row',
    async (_kind, load) => {
      const handle = await load();
      const row = {
        ...INVITATION_ROW,
        created_by: 'inviter-1',
        vendor_email: INVITEE,
      };

      await handle(row).catch(() => undefined);

      expect(loggerCalls.length).toBeGreaterThan(0);
      expect(loggerCalls[0]![0]).toMatchObject({ invitationId: 7 });
      expect(JSON.stringify(loggerCalls)).not.toContain(RESEND_TOKEN);
    },
  );
});
