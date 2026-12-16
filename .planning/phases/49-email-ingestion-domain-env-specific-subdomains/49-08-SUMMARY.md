# Plan 49-08 Summary — Env-Isolation Gate in /api/email/ingest

**Phase:** 49 — Email Ingestion Domain — Env-Specific Subdomains
**Plan:** 08 (inserted follow-up after Resend webhook architecture discovery)
**Executed:** 2026-05-24
**Status:** COMPLETE
**Requirements addressed:** EMDOMAIN-04 (application-layer enforcement)

## Objective

Close the cross-env ingest hole identified mid-Wave-3: Resend webhooks are account-wide (verified against Resend docs 2026-05-24), so every `email.received` event fans out to every subscribed webhook URL regardless of which receiving domain the mail was addressed to. The existing 3 webhooks (dev/qa/prod URLs) all fire for every received email, leaving env-isolation dependent on Vercel deployment protection (fragile and silent if disabled). Add a recipient-domain check inside `/api/email/ingest` so each env explicitly drops mail not addressed to its own `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`.

## What changed

| File | Change |
|------|--------|
| `apps/web/lib/env/email-domain.ts` | Added `isAcceptedRecipient(recipientEmail, expectedDomain)` helper — pure function, case-insensitive, returns false on malformed input. Co-located with existing `EMAIL_INGEST_DOMAIN` Zod constant. |
| `apps/web/lib/env/__tests__/email-domain.test.ts` | Added 4 unit tests for the helper (positive match, negative mismatch, case-insensitivity, malformed input). |
| `apps/web/app/api/email/ingest/route.ts` | Imported helper at top + inserted gate between basic-fields validation (line 357) and slug extraction (was line 362). On mismatch: returns `200 { skipped: true, reason: 'recipient_domain_mismatch', expected: <domain> }` so Resend treats as delivered (no retry storm). |
| `.planning/REQUIREMENTS.md` | Cross-referenced Plan 49-08 against EMDOMAIN-04 acceptance row + traceability table. |
| `.planning/ROADMAP.md` | Added 49-08 plan row under Phase 49; plan count 7 → 8. |

## Commits

| Hash | Message |
|------|---------|
| `82304fc1` | feat(49-08): add isAcceptedRecipient helper to email-domain module |
| `bf93eea6` | test(49-08): add 4 unit tests for isAcceptedRecipient |
| `d14cca52` | feat(49-08): env-isolation gate in /api/email/ingest (filter by NEXT_PUBLIC_EMAIL_INGEST_DOMAIN) |
| (this commit) | docs(49-08): complete env-isolation gate plan (SUMMARY + STATE + ROADMAP + REQUIREMENTS) |

## Tests

`pnpm --filter web exec vitest run lib/env/__tests__/email-domain.test.ts`

```
 ✓ lib/env/__tests__/email-domain.test.ts (9 tests) 28ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
```

5 existing + 4 new = 9 total, all passing. No regression.

## Grep evidence (acceptance criteria)

| Criterion | Command | Expected | Observed |
|-----------|---------|----------|----------|
| Helper exported | `grep -c "export function isAcceptedRecipient" apps/web/lib/env/email-domain.ts` | 1 | 1 |
| EMAIL_INGEST_DOMAIN preserved | `grep -c "export const EMAIL_INGEST_DOMAIN" apps/web/lib/env/email-domain.ts` | 1 | 1 |
| Test block added | `grep -c "describe('isAcceptedRecipient'" apps/web/lib/env/__tests__/email-domain.test.ts` | 1 | 1 |
| Import wired in route | `grep -c "isAcceptedRecipient" apps/web/app/api/email/ingest/route.ts` | ≥2 | 3 (import + call + comment) |
| Gate body present | `grep -c "recipient_domain_mismatch" apps/web/app/api/email/ingest/route.ts` | 1 | 1 |
| Path alias used | `grep -c "~/lib/env/email-domain" apps/web/app/api/email/ingest/route.ts` | 1 | 1 |
| Typecheck clean (no NEW errors) | `pnpm --filter web typecheck` | only pre-existing exceljs TS2307 | confirmed |

## Cross-env root cause (1-paragraph)

Resend's webhook documentation (verified 2026-05-24 via WebFetch on `https://resend.com/docs/dashboard/receiving/introduction`) confirms webhooks are account-wide event subscriptions, not domain-scoped: *"any email sent to your receiving domain will be received by Resend and forwarded to your webhook. You can intelligently route based on the `to` field in the webhook event."* The original Phase 49 plan assumed (incorrectly) that Resend would route mail to each subdomain to its own webhook. In reality every webhook subscribed to `email.received` fires for every received email across the account; per-env URL isolation is then enforced only by which env's webhook secret each handler accepts — and since each env has its own working secret, a webhook fired with that env's secret WOULD validate and write to that env's `incoming_emails`. The latent cross-pollution has been masked by Vercel deployment protection (the dev/qa Vercel deploys return 401 to external POSTs before reaching the handler), but that's a deploy-config side effect, not an architectural property. Plan 49-08 makes env isolation explicit at the application layer: the handler reads `EMAIL_INGEST_DOMAIN` (set per-env in Vercel via `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`) and short-circuits with `200 { skipped: true }` on any recipient domain mismatch. The gate runs after Svix signature validation (so it's belt-and-braces on top of the existing auth), before the Supabase account lookup (so mismatched mail never writes anywhere).

## Architecture impact

Three webhooks pointing at three env URLs now behave correctly even without Vercel deployment protection:

| Mail arrives at | Dev handler | QA handler | Prod handler |
|-----------------|-------------|------------|--------------|
| `mail.dev.trizel.ai` | gate passes → write to dev | gate skip 200 | gate skip 200 |
| `mail.qa.trizel.ai` | gate skip 200 | gate passes → write to qa | gate skip 200 |
| `trizel.ai` | gate skip 200 | gate skip 200 | gate passes → write to prod |

Each Vercel env's `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` is the source of truth for "what mail this env accepts". Missing env var → Zod `.parse()` fails at module load → deploy crashes loudly at boot (not silently misbehaves at runtime).

## Open items (deferred to Plan 49-05 ops execution)

- DNS records for `mail.dev.trizel.ai` and `mail.qa.trizel.ai` (Cloudflare, after Resend issues record values)
- Resend domain entries for `mail.dev.trizel.ai` and `mail.qa.trizel.ai`
- Resend webhook entries for the new domains (account-wide; each gets its own Svix secret to put in Vercel)
- Vercel env vars per env (`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` + `NEXT_RESEND_WEBHOOK_SECRET`)
- Smoke-test send + Supabase row verification

---

*Phase: 49-email-ingestion-domain-env-specific-subdomains*
*Plan executed inline: 2026-05-24*
