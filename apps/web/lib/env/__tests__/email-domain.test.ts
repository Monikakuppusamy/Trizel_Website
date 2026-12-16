import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Phase 49 Plan 49-02 — EMDOMAIN-01 prep.
//
// Behavioural contract for apps/web/lib/env/email-domain.ts:
// - Reads NEXT_PUBLIC_EMAIL_INGEST_DOMAIN at module load.
// - Validates via Zod: required, bare-domain regex (no @, no protocol, no path).
// - Exports a single constant `EMAIL_INGEST_DOMAIN: string`.
//
// Tests use vi.resetModules() + dynamic import so the module's top-level
// `.parse()` re-runs against the per-test process.env value, mirroring the
// pattern documented in 49-PATTERNS.md (§"Env-stub pattern").

describe('apps/web/lib/env/email-domain', () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (ORIGINAL === undefined) {
      delete process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;
    } else {
      process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = ORIGINAL;
    }
    vi.resetModules();
  });

  it('exports EMAIL_INGEST_DOMAIN = "dev.trizel.ai" when env var is "dev.trizel.ai"', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'dev.trizel.ai';
    const mod = await import('../email-domain');
    expect(mod.EMAIL_INGEST_DOMAIN).toBe('dev.trizel.ai');
  });

  it('exports EMAIL_INGEST_DOMAIN = "trizel.ai" when env var is "trizel.ai"', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'trizel.ai';
    const mod = await import('../email-domain');
    expect(mod.EMAIL_INGEST_DOMAIN).toBe('trizel.ai');
  });

  it('throws ZodError referencing "NEXT_PUBLIC_EMAIL_INGEST_DOMAIN is required" when env var is undefined', async () => {
    delete process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;
    await expect(import('../email-domain')).rejects.toThrow(
      /NEXT_PUBLIC_EMAIL_INGEST_DOMAIN is required/,
    );
  });

  it('throws ZodError when env var contains protocol prefix ("https://trizel.ai/")', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'https://trizel.ai/';
    await expect(import('../email-domain')).rejects.toThrow(/bare domain/);
  });

  it('throws ZodError when env var contains @ char ("noreply@trizel.ai")', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'noreply@trizel.ai';
    await expect(import('../email-domain')).rejects.toThrow(/bare domain/);
  });
});

// Phase 49 Plan 49-08 — env-isolation gate. Resend webhooks are account-wide
// (verified against Resend docs 2026-05-24); each Vercel deploy's
// /api/email/ingest must explicitly drop mail not addressed to its own
// NEXT_PUBLIC_EMAIL_INGEST_DOMAIN.

describe('isAcceptedRecipient', () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (ORIGINAL === undefined) {
      delete process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;
    } else {
      process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = ORIGINAL;
    }
    vi.resetModules();
  });

  it('returns true when recipient domain matches expected', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'mail.dev.trizel.ai';
    const { isAcceptedRecipient } = await import('../email-domain');
    expect(
      isAcceptedRecipient('invoices+lovisa@mail.dev.trizel.ai', 'mail.dev.trizel.ai'),
    ).toBe(true);
  });

  it('returns false when recipient domain differs (prod mail hitting dev handler)', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'mail.dev.trizel.ai';
    const { isAcceptedRecipient } = await import('../email-domain');
    expect(
      isAcceptedRecipient('invoices+lovisa@trizel.ai', 'mail.dev.trizel.ai'),
    ).toBe(false);
  });

  it('is case-insensitive on both sides', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'mail.dev.trizel.ai';
    const { isAcceptedRecipient } = await import('../email-domain');
    expect(
      isAcceptedRecipient('Invoices+Slug@MAIL.DEV.trizel.ai', 'mail.dev.trizel.ai'),
    ).toBe(true);
  });

  it('returns false on malformed recipient (no @)', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'trizel.ai';
    const { isAcceptedRecipient } = await import('../email-domain');
    expect(isAcceptedRecipient('not-an-email', 'trizel.ai')).toBe(false);
  });
});
