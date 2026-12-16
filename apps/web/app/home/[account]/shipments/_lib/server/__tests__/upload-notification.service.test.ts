/**
 * Phase 44 Plan 04 — Vitest unit tests for `upload-notification.service.ts`.
 *
 * Covers POOPT-NOTIFY-01/02/03:
 *  T1: no-op when both attention counts are zero
 *  T2: single in-app insert on attention with locked D-13 templates
 *  T3: single mailer envelope, BCC remaining recipients
 *  T4: mailer rejection caught + warn-logged + non-fatal
 *  T5: notification insert failure rethrows (no mailer call)
 *  T6: recipient fallback to primary owner when no shipments.manage members
 *
 * Mocks: @kit/notifications/api, @kit/mailers, @kit/shared/logger,
 * server-only, and a hand-rolled supabase chain mock for `accounts_memberships`,
 * `accounts`, and `auth.admin.listUsers`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// --- mock server-only ------------------------------------------------------
vi.mock('server-only', () => ({}));

// --- mock @kit/notifications/api ------------------------------------------
const createNotificationMock = vi.fn();
vi.mock('@kit/notifications/api', () => ({
  createNotificationsApi: () => ({
    createNotification: createNotificationMock,
  }),
}));

// --- mock @kit/mailers -----------------------------------------------------
const sendEmailMock = vi.fn();
vi.mock('@kit/mailers', () => ({
  getMailer: async () => ({
    sendEmail: sendEmailMock,
  }),
}));

// --- mock @kit/shared/logger ----------------------------------------------
const loggerInfo = vi.fn();
const loggerWarn = vi.fn();
const loggerError = vi.fn();
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({
    info: loggerInfo,
    warn: loggerWarn,
    error: loggerError,
  }),
}));

// --- import the service after mocks --------------------------------------
import { createUploadNotificationService } from '../upload-notification.service';

// --- supabase mock helpers ------------------------------------------------
type Member = { user_id: string };

interface MockState {
  members: Member[];
  primaryOwnerId: string | null;
  authUsers: Array<{ id: string; email: string | null }>;
  membersError: { message: string } | null;
  accountError: { message: string } | null;
  authError: { message: string } | null;
}

function makeMockClient(state: MockState) {
  return {
    from(table: string) {
      if (table === 'accounts_memberships') {
        // Build a self-referencing chain: select(...).eq(...).eq(...) is awaitable
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.eq = vi.fn(() => builder);
        builder.then = (resolve: (v: unknown) => unknown) =>
          resolve({
            data: state.membersError ? null : state.members,
            error: state.membersError,
          });
        return builder;
      }
      if (table === 'accounts') {
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.eq = vi.fn(() => builder);
        builder.single = vi.fn().mockResolvedValue({
          data: state.accountError
            ? null
            : { primary_owner_user_id: state.primaryOwnerId },
          error: state.accountError,
        });
        return builder;
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({
          data: { users: state.authUsers },
          error: state.authError,
        }),
      },
    },
  } as unknown as Parameters<typeof createUploadNotificationService>[0];
}

const ACCOUNT_ID = '00000000-0000-0000-0000-0000000000aa';
const ACCOUNT_SLUG = 'acme-lsp';
const FILE_NAME = 'jan-shipments.xlsx';

function emptySummary() {
  return {
    updateCount: 0,
    createCount: 0,
    skipCount: 0,
    errorCount: 0,
    unmatchedCount: 0,
    noPoCount: 0,
  };
}

function attentionSummary(unmatched: number, noPo: number) {
  return { ...emptySummary(), unmatchedCount: unmatched, noPoCount: noPo };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('upload-notification.service', () => {
  it('no-ops when both unmatched and noPo counts are zero', async () => {
    const client = makeMockClient({
      members: [],
      primaryOwnerId: null,
      authUsers: [],
      membersError: null,
      accountError: null,
      authError: null,
    });
    const service = createUploadNotificationService(client);

    await service.notifyUploadOutcome({
      accountId: ACCOUNT_ID,
      accountSlug: ACCOUNT_SLUG,
      fileName: FILE_NAME,
      summary: emptySummary(),
    });

    expect(createNotificationMock).not.toHaveBeenCalled();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('inserts exactly one in-app notification with locked D-13 templates', async () => {
    const client = makeMockClient({
      members: [{ user_id: 'u1' }],
      primaryOwnerId: null,
      authUsers: [{ id: 'u1', email: 'manager@x.com' }],
      membersError: null,
      accountError: null,
      authError: null,
    });
    const service = createUploadNotificationService(client);

    await service.notifyUploadOutcome({
      accountId: ACCOUNT_ID,
      accountSlug: ACCOUNT_SLUG,
      fileName: FILE_NAME,
      summary: attentionSummary(3, 1),
    });

    expect(createNotificationMock).toHaveBeenCalledTimes(1);
    expect(createNotificationMock).toHaveBeenCalledWith({
      account_id: ACCOUNT_ID,
      type: 'warning',
      channel: 'in_app',
      body:
        'Upload jan-shipments.xlsx imported 3 unmatched and 1 blank-PO ' +
        'shipment(s). Review in Unmatched POs.',
      link: '/home/acme-lsp/shipments/unmatched-pos',
    });
  });

  it('sends exactly one mailer envelope, BCC remaining recipients', async () => {
    const client = makeMockClient({
      members: [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }],
      primaryOwnerId: null,
      authUsers: [
        { id: 'a', email: 'a@x.com' },
        { id: 'b', email: 'b@x.com' },
        { id: 'c', email: 'c@x.com' },
      ],
      membersError: null,
      accountError: null,
      authError: null,
    });
    const service = createUploadNotificationService(client);

    await service.notifyUploadOutcome({
      accountId: ACCOUNT_ID,
      accountSlug: ACCOUNT_SLUG,
      fileName: FILE_NAME,
      summary: attentionSummary(3, 1),
    });

    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const call = sendEmailMock.mock.calls[0]?.[0] as {
      to: string;
      bcc: string[];
      subject: string;
    };
    expect(call.to).toBe('a@x.com');
    expect(call.bcc).toEqual(['b@x.com', 'c@x.com']);
    expect(call.subject).toBe(
      'Action required: 4 shipment(s) need PO mapping',
    );
  });

  it('catches mailer failure and warn-logs (non-fatal); notification still committed', async () => {
    const client = makeMockClient({
      members: [{ user_id: 'a' }],
      primaryOwnerId: null,
      authUsers: [{ id: 'a', email: 'a@x.com' }],
      membersError: null,
      accountError: null,
      authError: null,
    });
    const sendError = new Error('SMTP unavailable');
    sendEmailMock.mockRejectedValueOnce(sendError);
    const service = createUploadNotificationService(client);

    await expect(
      service.notifyUploadOutcome({
        accountId: ACCOUNT_ID,
        accountSlug: ACCOUNT_SLUG,
        fileName: FILE_NAME,
        summary: attentionSummary(2, 0),
      }),
    ).resolves.toBeUndefined();

    expect(createNotificationMock).toHaveBeenCalledTimes(1);
    expect(loggerWarn).toHaveBeenCalled();
    const warnCall = loggerWarn.mock.calls[0]?.[0] as {
      name: string;
      error: unknown;
    };
    expect(warnCall.name).toBe('shipments.upload.notify');
    expect(warnCall.error).toBe(sendError);
  });

  it('rethrows when notification insert fails; mailer is not called', async () => {
    const client = makeMockClient({
      members: [{ user_id: 'a' }],
      primaryOwnerId: null,
      authUsers: [{ id: 'a', email: 'a@x.com' }],
      membersError: null,
      accountError: null,
      authError: null,
    });
    const insertError = new Error('notifications insert failed');
    createNotificationMock.mockRejectedValueOnce(insertError);
    const service = createUploadNotificationService(client);

    await expect(
      service.notifyUploadOutcome({
        accountId: ACCOUNT_ID,
        accountSlug: ACCOUNT_SLUG,
        fileName: FILE_NAME,
        summary: attentionSummary(1, 0),
      }),
    ).rejects.toBe(insertError);

    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('falls back to primary_owner email when no shipments.manage members exist', async () => {
    const client = makeMockClient({
      members: [],
      primaryOwnerId: 'owner-id',
      authUsers: [{ id: 'owner-id', email: 'owner@x.com' }],
      membersError: null,
      accountError: null,
      authError: null,
    });
    const service = createUploadNotificationService(client);

    await service.notifyUploadOutcome({
      accountId: ACCOUNT_ID,
      accountSlug: ACCOUNT_SLUG,
      fileName: FILE_NAME,
      summary: attentionSummary(1, 0),
    });

    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const call = sendEmailMock.mock.calls[0]?.[0] as {
      to: string;
      bcc: string[];
    };
    expect(call.to).toBe('owner@x.com');
    expect(call.bcc).toEqual([]);
  });
});
