# SECURITY FINDING · public shared secret on an RLS-bypassing endpoint

**22 Aug 2026 · found while executing T-0208 (admin-client bypass inventory) · SENSITIVE — internal only**
**Not ours to fix: this is Malvin SCM's platform. Route to Nagi via the founder (One-Gate: external comms).**

> **STATUS, 3 Nov 2026: fixed in SVaaN's repository by TRZ-100 (issue #113).** The route reads
> `SUPABASE_DB_WEBHOOK_SECRET`, the name CI, the env files, `turbo.json` and `setup-webhooks.sql`
> already use, and has no default. When the variable is unset it answers 500 naming it and processes
> nothing. The comparison is constant-time, and the header a caller sent is no longer logged.
> `app/api/invoices/trigger-validation/__tests__/route.test.ts` fails if the fallback or the old
> name comes back (both checked by putting each back). Recommended actions 3 and 4 below are done
> in code. **Still open, outside the code:** each environment's rate-card-approved DB webhook must
> send that environment's `SUPABASE_DB_WEBHOOK_SECRET` value (action 2), and the live Vercel
> environment was still not inspected. The finding text below is kept as written.

## Finding

`POST /api/invoices/trigger-validation` runs on the **service-role client**, which bypasses RLS. Its
only authentication is a shared secret compared against a header:

```ts
// apps/web/app/api/invoices/trigger-validation/route.ts:35
const WEBHOOK_SECRET = process.env.SUPABASE_WEBHOOK_SECRET || 'WEBHOOKSECRET';
...
if (webhookSignature !== WEBHOOK_SECRET) return 401;
```

Three facts make the fallback the likely live value:

1. **The code reads `SUPABASE_WEBHOOK_SECRET`** · 1 occurrence in the codebase.
2. **CI defines a differently-named variable** · `.github/workflows/workflow.yml` sets
   `SUPABASE_DB_WEBHOOK_SECRET`. Nothing in the repo defines `SUPABASE_WEBHOOK_SECRET`.
3. **The literal string is baked into a shipped migration**, not merely into seed data:
   `supabase/migrations/20250729110713_fix_rate_card_approval_email_notifications.sql:19` sends
   `"X-Supabase-Event-Signature":"WEBHOOKSECRET"`. Same literal in
   `add_vendor_invitation_trigger.sql` and three places in `seeds/seed.sql`.

**CORRECTED 22 Aug (caught during disclosure drafting, verified against the export):** the original
version of this paragraph claimed production "must accept WEBHOOKSECRET" because the migration
shipped. **That inference does not hold.** The `20250729110713` trigger is wrapped in an
`IF EXISTS (... datname LIKE '%local%')` guard ("For local development only") and targets
`/api/db/webhook`, not this endpoint. The only trigger hitting `/api/invoices/trigger-validation`
with the literal is `seed.sql:164`, pointing at `host.docker.internal` (local). Production webhooks
are created by hand from `scripts/setup-webhooks.sql`, which uses `CHANGE_ME_SECRET` placeholders
invisible to us.

**What survives, and it still matters:** the fallback fails OPEN to a string published in the repo,
and the variable the code reads (`SUPABASE_WEBHOOK_SECRET`) is defined nowhere in the repo while a
similarly named one (`SUPABASE_DB_WEBHOOK_SECRET`) is defined everywhere. Whether production is
exposed is a QUESTION only the Vercel environment can answer, and one look answers it.

## CORRECTION · 22 Aug 2026 (verified against the export)

**The "shipped migration" argument below does not hold. Do not repeat it externally.**

The claim that production must accept `WEBHOOKSECRET` because migration `20250729110713` ships a
trigger sending it is wrong on three counts:

- That migration's trigger is wrapped in `IF EXISTS (SELECT 1 FROM pg_database WHERE ... datname
  LIKE '%local%')`, with the comment *"For local development only · in production, create via
  Supabase Dashboard"*. It creates nothing in production.
- It posts to `/api/db/webhook`, **not** `/api/invoices/trigger-validation`. `/api/db/webhook` is a
  different route that verifies `SUPABASE_DB_WEBHOOK_SECRET` properly via `@kit/database-webhooks`.
  Same for `add_vendor_invitation_trigger.sql` (a "run this in Supabase Studio" script on a docker
  URL) and the Section 1 webhooks in `seeds/seed.sql`, which are labelled dev-only in the file.
- The only `WEBHOOKSECRET`-carrying trigger that does target `/api/invoices/trigger-validation` is
  `seeds/seed.sql:158`, pointing at `http://host.docker.internal:3000`. Local only. The production
  equivalent, `supabase/scripts/setup-webhooks.sql:214`, sends `CHANGE_ME_SECRET` against
  `CHANGE_ME_DOMAIN` · an operator-filled placeholder that is invisible from the code.

**What survives and is still worth escalating:** the fallback exists and fails **open** to a string
published in the repository; `SUPABASE_WEBHOOK_SECRET` is read in exactly one file and defined
nowhere in the repo, while the similarly named `SUPABASE_DB_WEBHOOK_SECRET` is defined in the env
files and CI. An operator populating Vercel from the repo's own config would never set the name this
route reads, which leaves the fallback live. That is a **question only the Vercel environment can
answer**, not a confirmed exposure.

The founder-gated email at
`iCloud › 02_ACTIVE_MISSIONS/SVaaN/Clients/Trizel — Broekman/Malvin SCM/Trizel Ai/email-drafts/2026-08-22-nagi-security-disclosure.md`
is written to the corrected position and bundles `BLK-06`.

---

## Impact

An unauthenticated caller who knows the string can POST arbitrary `vendor_account_id` and
`shipper_account_id` UUIDs and drive a service-role code path across tenant boundaries. Severity is
governed by what that path does with the ids, which has not been traced.

## What is NOT established

- The actual Vercel environment (no production access). If `SUPABASE_WEBHOOK_SECRET` is set there to
  a strong value, the fallback is dead — but the shipped trigger would then fail to authenticate,
  suggesting the feature would be broken rather than secure.
- Whether production's trigger was amended outside the migration history.
- The blast radius inside `createRateValidationService`.

**No live testing was performed against any Trizel environment.** This is static analysis of the
export, and the two checks that could confirm it need the founder or Nagi.

## Recommended actions (Malvin's to take)

1. Set `SUPABASE_WEBHOOK_SECRET` to a strong generated value in every environment.
2. Update the DB triggers to send that value; remove the literal from migrations and seeds.
3. Delete the `|| 'WEBHOOKSECRET'` fallback so a missing secret fails closed rather than open.
4. Reconcile the two names, `SUPABASE_WEBHOOK_SECRET` vs `SUPABASE_DB_WEBHOOK_SECRET`.

## Related

Same class as **BLK-06** (live Gemini key committed at `apps/web/start-supabase-with-env.sh`). Both
say the same thing about the platform's secret hygiene, and both are founder-gated because the
credentials belong to Malvin.
