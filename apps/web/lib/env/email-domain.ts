import { z } from 'zod';

// Read + validate at module load. NEXT_PUBLIC_ is inlined at build time per
// Next.js docs (https://nextjs.org/docs/app/guides/environment-variables —
// "Bundling Environment Variables for the Browser"), so this is safe to
// import from both client and server code.
export const EMAIL_INGEST_DOMAIN = z
  .string({
    required_error:
      'NEXT_PUBLIC_EMAIL_INGEST_DOMAIN is required (e.g., "trizel.ai", "dev.trizel.ai", "qa.trizel.ai"). Set it in apps/web/.env.* and in Vercel project env vars.',
  })
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, {
    message:
      'NEXT_PUBLIC_EMAIL_INGEST_DOMAIN must be a bare domain string (no @, no protocol, no path).',
  })
  .parse(process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN);

/**
 * Returns true iff `recipientEmail`'s host-part equals `expectedDomain` (case-insensitive).
 * Used by /api/email/ingest to enforce per-env isolation: each Vercel deploy only
 * processes mail addressed to its own `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, even though
 * Resend webhooks are account-wide (verified against Resend docs 2026-05-24) and
 * fan out every `email.received` event to every subscribed webhook URL.
 *
 * Returns false on malformed input (no `@`, multiple `@`, empty host).
 */
export function isAcceptedRecipient(
  recipientEmail: string,
  expectedDomain: string,
): boolean {
  const parts = recipientEmail.split('@');
  if (parts.length !== 2) return false;
  const host = parts[1]!.trim().toLowerCase();
  if (!host) return false;
  return host === expectedDomain.trim().toLowerCase();
}
