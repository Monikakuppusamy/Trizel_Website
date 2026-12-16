/**
 * TRZ-528 · Approving or rejecting an account application emails the applicant.
 *
 * Until now the review action only logged "Would send email". It now sends the decision through the app's mail path
 * (`@kit/mailers`, sender `EMAIL_SENDER`) with the `account-application-decision` template. These tests render the
 * real template and stop at the mailer: approval and rejection each send the matching email to the applicant; only
 * the rejection reason reaches the applicant, never the reviewer's internal notes; the other statuses send nothing; a
 * decided application cannot be decided again; a mail failure leaves the decision standing and is reported back; a
 * failed account creation sends nothing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ emails: [] as Array<{ to: string; from: string; subject: string; html: string }> }));
const mailer = vi.hoisted(() => ({ fail: false }));
const db = vi.hoisted(() => ({
  applications: {} as Record<string, Record<string, unknown>>,
  users: {} as Record<string, { email?: string }>,
  /** Current status per application id, as the guarded update sees it. */
  status: {} as Record<string, string>,
  updates: [] as Array<{ status: string; reviewNotes?: string; rejectionReason?: string; reviewedBy?: string }>,
}));
const calls = vi.hoisted(() => ({ accountsCreated: 0, accountCreationFails: false, notSuperAdmin: false }));

vi.mock('server-only', () => ({}));
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock('@kit/mailers', () => ({
  getMailer: async () => ({
    sendEmail: async (email: { to: string; from: string; subject: string; html: string }) => {
      if (mailer.fail) throw new Error('SMTP refused');
      sent.emails.push(email);
    },
  }),
}));
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from: (table: string) => {
      let id = '';
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => ((id = value), query),
        maybeSingle: () => Promise.resolve({ data: db.applications[`${table}:${id}`] ?? null, error: null }),
      };
      return query;
    },
    auth: {
      admin: {
        getUserById: async (userId: string) => ({ data: { user: db.users[userId] ?? null }, error: null }),
      },
    },
  }),
}));
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: 'admin-user' } } }) },
  }),
}));
vi.mock('~/lib/server/require-super-admin', () => ({
  requireSuperAdmin: async () => {
    if (calls.notSuperAdmin) throw new Error('Not a super admin');
    return true;
  },
}));
vi.mock('../get-account-applications', async (importOriginal) => {
  const { ApplicationNotOpenError } = await importOriginal<typeof import('../get-account-applications')>();
  return {
    ApplicationNotOpenError,
    // Mirrors the real guarded update: with `onlyFrom`, a status outside it changes nothing and throws. The real
    // function's guard is pinned by update-application-status.test.ts.
    updateApplicationStatus: async (
      _type: string,
      id: string,
      status: string,
      reviewNotes?: string,
      options: { rejectionReason?: string; onlyFrom?: string[]; reviewedBy?: string } = {},
    ) => {
      if (options.onlyFrom && !options.onlyFrom.includes(db.status[id] ?? '')) {
        throw new ApplicationNotOpenError();
      }
      db.status[id] = status;
      db.updates.push({ status, reviewNotes, rejectionReason: options.rejectionReason, reviewedBy: options.reviewedBy });
      return { success: true };
    },
  };
});
vi.mock('../create-account-from-application', () => ({
  createAccountFromApplication: async () => {
    if (calls.accountCreationFails) throw new Error('Failed to create account');
    calls.accountsCreated += 1;
    return { id: 'new-account' };
  },
}));

import { reviewApplicationAction } from '../application-actions';
import { sendApplicationDecisionEmail } from '../application-decision-email';

const SHIPPER_APP = 'e1000000-0000-4000-8000-000000000001';
const LSP_APP = 'e2000000-0000-4000-8000-000000000002';

beforeEach(() => {
  process.env.EMAIL_SENDER = 'noreply@test.trizel.ai';
  sent.emails.length = 0;
  mailer.fail = false;
  calls.accountsCreated = 0;
  calls.accountCreationFails = false;
  calls.notSuperAdmin = false;
  db.updates.length = 0;
  db.status = { [SHIPPER_APP]: 'submitted', [LSP_APP]: 'under_review' };
  db.applications = {
    [`shipper_account_applications:${SHIPPER_APP}`]: {
      company_name: 'Acme Imports',
      company_email: 'office@acme.test',
      user_id: 'shipper-user',
    },
    [`lsp_account_applications:${LSP_APP}`]: {
      company_name: 'Fast Freight',
      company_email: 'hello@fastfreight.test',
      applicant_user_id: 'lsp-user',
    },
  };
  db.users = { 'shipper-user': { email: 'owner@acme.test' }, 'lsp-user': { email: 'ops@fastfreight.test' } };
});

describe('TRZ-528 · application review emails', () => {
  it('approving a shipper application creates the account and emails the applicant the approval', async () => {
    const result = await reviewApplicationAction({
      applicationType: 'shipper',
      applicationId: SHIPPER_APP,
      status: 'approved',
      reviewNotes: 'Internal: all documents in order',
    });

    expect(calls.accountsCreated).toBe(1);
    expect(result).toEqual({ success: true, email: { sent: true, to: 'owner@acme.test' } });
    expect(sent.emails).toHaveLength(1);
    const [email] = sent.emails;
    expect(email).toMatchObject({ to: 'owner@acme.test', from: 'noreply@test.trizel.ai' });
    expect(email!.subject).toMatch(/Acme Imports is approved/);
    expect(email!.html).toContain('Application Approved');
    expect(email!.html).toContain('shipper account application for Acme Imports has been approved');
    expect(email!.html).toContain('/auth/sign-in');
    expect(email!.html).not.toContain('Internal: all documents in order');
  });

  it('records the super admin who decided, on the decision and on an account-creation rollback (review follow-up 5)', async () => {
    await reviewApplicationAction({ applicationType: 'shipper', applicationId: SHIPPER_APP, status: 'approved' });
    calls.accountCreationFails = true;
    await reviewApplicationAction({ applicationType: 'lsp', applicationId: LSP_APP, status: 'approved' });

    expect(db.updates.map((u) => u.reviewedBy)).toEqual(['admin-user', 'admin-user', 'admin-user']);
  });

  it('the approval asks the applicant to sign in to complete activation, not that the account is ready (review 2)', async () => {
    await reviewApplicationAction({ applicationType: 'shipper', applicationId: SHIPPER_APP, status: 'approved' });

    const [email] = sent.emails;
    expect(email!.html).toContain('Sign in to complete the activation of your account');
    expect(email!.html).not.toContain('Your account is ready');
  });

  it('a company name with & and an apostrophe is escaped once in the body and not at all in the subject (review 1)', async () => {
    db.applications[`shipper_account_applications:${SHIPPER_APP}`]!.company_name = "Smith & Sons O'Brien A/S";

    await reviewApplicationAction({ applicationType: 'shipper', applicationId: SHIPPER_APP, status: 'approved' });

    const [email] = sent.emails;
    expect(email!.subject).toBe("Your TestProduct account for Smith & Sons O'Brien A/S is approved");
    // React escapes the body once: & becomes &amp; and ' becomes &#x27;. Never twice.
    expect(email!.html).toContain('Smith &amp; Sons O&#x27;Brien A/S');
    expect(email!.html).not.toContain('&amp;amp;');
    expect(email!.html).not.toContain('&amp;#x27;');
    expect(email!.html).not.toContain('&amp;#39;');
  });

  it('rejecting an LSP application emails the applicant the rejection reason, never the internal notes', async () => {
    const result = await reviewApplicationAction({
      applicationType: 'lsp',
      applicationId: LSP_APP,
      status: 'rejected',
      reviewNotes: 'Internal: director on a watch list, do not say so',
      rejectionReason: 'Business registration could not be verified',
    });

    expect(calls.accountsCreated).toBe(0);
    expect(result.email).toEqual({ sent: true, to: 'ops@fastfreight.test' });
    expect(db.updates).toEqual([
      {
        status: 'rejected',
        reviewNotes: 'Internal: director on a watch list, do not say so',
        rejectionReason: 'Business registration could not be verified',
        reviewedBy: 'admin-user',
      },
    ]);
    expect(sent.emails).toHaveLength(1);
    const [email] = sent.emails;
    expect(email!.to).toBe('ops@fastfreight.test');
    expect(email!.subject).toMatch(/application for Fast Freight/);
    expect(email!.subject).not.toMatch(/approved/);
    expect(email!.html).toContain('Application Not Approved');
    expect(email!.html).toContain('logistics provider (LSP) account for Fast Freight');
    expect(email!.html).toContain('Business registration could not be verified');
    expect(email!.html).not.toContain('watch list');
    expect(email!.html).not.toContain('/auth/sign-in');
  });

  it('a rejection with internal notes only (the review dialog) emails no reason and none of the notes', async () => {
    await reviewApplicationAction({
      applicationType: 'shipper',
      applicationId: SHIPPER_APP,
      status: 'rejected',
      reviewNotes: 'Internal: duplicate of another application',
    });

    expect(sent.emails).toHaveLength(1);
    expect(sent.emails[0]!.html).toContain('Application Not Approved');
    expect(sent.emails[0]!.html).not.toContain('duplicate of another application');
    expect(sent.emails[0]!.html).not.toMatch(/>Reason</);
  });

  it.each(['under_review', 'documents_pending'] as const)('marking an application %s sends no email', async (status) => {
    const result = await reviewApplicationAction({
      applicationType: 'shipper',
      applicationId: SHIPPER_APP,
      status,
      reviewNotes: 'note',
    });

    expect(result).toEqual({ success: true, email: null });
    expect(sent.emails).toEqual([]);
  });

  it.each([
    ['rejected after it was approved', 'approved', 'rejected'],
    ['approved a second time', 'approved', 'approved'],
    ['approved after it was rejected', 'rejected', 'approved'],
  ] as const)('a decided application cannot be %s: nothing changes and no email is sent', async (_case, decided, next) => {
    db.status[SHIPPER_APP] = decided;

    // Returned, not thrown: Next.js hides a thrown server-action message in production (review follow-up 8).
    await expect(
      reviewApplicationAction({ applicationType: 'shipper', applicationId: SHIPPER_APP, status: next, reviewNotes: '' }),
    ).resolves.toEqual({ success: false, error: expect.stringContaining('no longer open for review'), email: null });

    expect(db.status[SHIPPER_APP]).toBe(decided);
    expect(calls.accountsCreated).toBe(0);
    expect(sent.emails).toEqual([]);
  });

  it.each([
    ['an unknown status', { status: 'deleted' }],
    ['an unknown application type', { applicationType: 'partner' }],
    ['an application id that is not a uuid', { applicationId: '1; drop table x' }],
  ])('refuses %s before touching anything', async (_case, override) => {
    await expect(
      reviewApplicationAction({
        applicationType: 'shipper',
        applicationId: SHIPPER_APP,
        status: 'approved',
        ...override,
      } as never),
    ).rejects.toThrow();

    expect(db.updates).toEqual([]);
    expect(sent.emails).toEqual([]);
  });

  it('refuses a caller who is not a super admin before anything is read or changed (review follow-up 4)', async () => {
    calls.notSuperAdmin = true;

    await expect(
      reviewApplicationAction({ applicationType: 'shipper', applicationId: SHIPPER_APP, status: 'approved' }),
    ).rejects.toThrow('Not a super admin');

    expect(db.updates).toEqual([]);
    expect(calls.accountsCreated).toBe(0);
    expect(sent.emails).toEqual([]);
  });

  it('a mail failure leaves the decision standing and reports that the email was not sent', async () => {
    mailer.fail = true;

    const result = await reviewApplicationAction({
      applicationType: 'shipper',
      applicationId: SHIPPER_APP,
      status: 'rejected',
      reviewNotes: 'Incomplete',
    });

    expect(db.status[SHIPPER_APP]).toBe('rejected');
    expect(result).toEqual({ success: true, email: { sent: false, reason: 'the mail service refused or failed' } });
  });

  it('a failed account creation puts the application back to under review and sends nothing', async () => {
    calls.accountCreationFails = true;

    await expect(
      reviewApplicationAction({ applicationType: 'lsp', applicationId: LSP_APP, status: 'approved', reviewNotes: '' }),
    ).resolves.toEqual({ success: false, error: expect.stringContaining('back under review'), email: null });

    expect(db.updates.map((u) => u.status)).toEqual(['approved', 'under_review']);
    expect(sent.emails).toEqual([]);
  });

  describe('who receives the email', () => {
    it('the company email when the applicant has no sign-in address', async () => {
      db.users = {};

      await expect(
        sendApplicationDecisionEmail({ applicationType: 'shipper', applicationId: SHIPPER_APP, decision: 'approved' }),
      ).resolves.toEqual({ sent: true, to: 'office@acme.test' });
    });

    it('nobody, reported, when the application has no address at all', async () => {
      db.users = {};
      db.applications[`lsp_account_applications:${LSP_APP}`]!.company_email = null;

      await expect(
        sendApplicationDecisionEmail({ applicationType: 'lsp', applicationId: LSP_APP, decision: 'rejected' }),
      ).resolves.toEqual({ sent: false, reason: 'no email address on the application' });
      expect(sent.emails).toEqual([]);
    });

    it('nobody, reported, when EMAIL_SENDER is not set', async () => {
      delete process.env.EMAIL_SENDER;

      await expect(
        sendApplicationDecisionEmail({ applicationType: 'lsp', applicationId: LSP_APP, decision: 'approved' }),
      ).resolves.toEqual({ sent: false, reason: 'EMAIL_SENDER is not set' });
    });

    it('nobody, reported, for an unknown application', async () => {
      await expect(
        sendApplicationDecisionEmail({
          applicationType: 'lsp',
          applicationId: 'e3000000-0000-4000-8000-000000000003',
          decision: 'approved',
        }),
      ).resolves.toEqual({ sent: false, reason: 'application not found' });
    });
  });
});
