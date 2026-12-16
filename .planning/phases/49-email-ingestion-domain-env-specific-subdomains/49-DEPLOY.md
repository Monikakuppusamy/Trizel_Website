# Phase 49 Deploy Runbook — Email Ingestion Domain Env-Specific Subdomains

**Owner:** Phase 49 executor + Trizel-AI DNS / Resend / Vercel admin
**Estimated execution time:** 30-45 minutes (most of the wall-clock is waiting for DNS propagation + Resend verification)
**Pre-requisites:** Plans 49-01, 49-02, 49-03, 49-04 merged to `develop` (code + env files + REQUIREMENTS landed). Plan 49-06 (this runbook) authored.
**Cutover order:** DNS records FIRST → Resend routes SECOND → smoke test THIRD → code deploy FOURTH (already merged when this runbook runs) → retire legacy routes FIFTH. (Per CONTEXT.md D-08 / RESEARCH.md §"Zero-downtime cutover order".)

> **Read Section 6 first.** Six common pitfalls have already bitten operators in comparable Resend + Next.js + Vercel setups. Pre-loading them takes 2 minutes and prevents 30 minutes of "why isn't this working" mid-cutover.

---

## Section 1 — DNS Records (Cloudflare)

> **CNAME conflict — the mailbox hosts are sub-subdomains.** The apex hostnames `dev.trizel.ai` and `qa.trizel.ai` are CNAMEs pointing at Vercel (they serve the dev/qa app). Per RFC 1034 a CNAME cannot coexist with any other record type at the same name — so we cannot put the inbound MX at `dev.trizel.ai`. The mailbox lives at the sub-subdomains `mail.dev.trizel.ai` and `mail.qa.trizel.ai`, which have no CNAME and so accept MX records cleanly. The user-facing mailbox is `invoices+slug@mail.dev.trizel.ai` (similar for qa). Outbound `from:` mail still uses `noreply@dev.trizel.ai` because Resend's sending records live on `send.dev.trizel.ai` (no conflict — that sub-subdomain has no CNAME).

For each of `mail.dev.trizel.ai` and `mail.qa.trizel.ai`, add 3 records in Cloudflare DNS on the `trizel.ai` zone. The exact values come from the Resend dashboard when you add the receiving domain in Section 2 — Sections 1 and 2 are interlocked. Do NOT assume legacy AWS-SES MX hostnames; let Resend tell you what to enter.

| Record    | Hostname                                              | Type | Value source                                                        | Notes                                                 |
| --------- | ----------------------------------------------------- | ---- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| MX        | `mail.dev.trizel.ai`                                  | MX   | Resend dashboard ("Add Domain" flow)                                | Priority 10. Single host value per RESEARCH.md A1.    |
| SPF (TXT) | `mail.dev.trizel.ai`                                  | TXT  | Typically `v=spf1 include:_spf.resend.com ~all` (Resend confirms)   | Optional for inbound-only; harmless if present.       |
| DKIM (TXT) | `<resend-selector>._domainkey.mail.dev.trizel.ai`    | TXT  | Resend-issued public key                                            | Long value (~ 200+ chars); copy-paste carefully.      |

Repeat all 3 records for `mail.qa.trizel.ai`. **Prod `trizel.ai` records already exist — DO NOT modify them** (prod has an apex MX because the apex has no CNAME — only the dev/qa subdomain apexes are CNAMEs).

Optional but recommended:

| Record       | Hostname                     | Type | Value                | Notes                                                                |
| ------------ | ---------------------------- | ---- | -------------------- | -------------------------------------------------------------------- |
| DMARC (TXT) | `_dmarc.mail.dev.trizel.ai`  | TXT  | `v=DMARC1; p=none;`  | Monitor-only. Tighten to `p=quarantine`/`reject` after observation. |

**Verification:** Once Cloudflare has propagated (typically <5 min on an active zone):

```bash
dig +short MX mail.dev.trizel.ai
dig +short MX mail.qa.trizel.ai
```

Both should return the Resend MX target. If the value is empty, Cloudflare hasn't propagated yet — wait 5 min and retry.

> **About the old failed `dev.trizel.ai` / `qa.trizel.ai` Resend domains:** They were added before the CNAME conflict was understood. Their Receiving MX is permanently "Failed" — that's expected and inert. Leave the entries in Resend (their sending DKIM/SPF records on `send.dev.trizel.ai` / `send.qa.trizel.ai` are verified and continue to power outbound `noreply@dev.trizel.ai` mail). Or, if you want to clean up the cosmetic warning, edit the domain in Resend to disable Receiving — that removes the failed-MX requirement.

---

## Section 2 — Resend Inbound Routes

1. In the Resend dashboard, go to **Domains** → click **Add Domain** → enter `mail.dev.trizel.ai`. Resend shows the MX / TXT / DKIM record values — use them in Section 1 above (Sections 1 and 2 are interlocked: you add the domain in Resend, Resend tells you the records, you add the records in Cloudflare, Resend verifies).
2. Wait for Resend to verify all 3 DNS records (typically 1-5 minutes on an active zone).
3. Add an inbound route on `mail.dev.trizel.ai`:
   - **Webhook URL:** `https://dev.trizel.ai/api/email/ingest` (the app URL — unchanged from before; the existing webhook entry already points here).
   - **Route pattern:** catch-all. Resend routes by destination domain, not by `+slug` — the slug filter happens server-side in `/api/email/ingest` (`apps/web/app/api/email/ingest/route.ts:362`, regex `/\+(.+)@/` is domain-agnostic).
   - **Signing secret:** Resend generates a per-route Svix secret — copy it. Paste into Vercel **Development** env var `NEXT_RESEND_WEBHOOK_SECRET` (see Section 3).
4. Repeat for `mail.qa.trizel.ai`:
   - **Webhook URL:** `https://qa.trizel.ai/api/email/ingest`
   - **Signing secret:** paste into Vercel **QA Custom Environment** env var `NEXT_RESEND_WEBHOOK_SECRET`.
5. The existing `trizel.ai` Resend inbound route stays in place for Prod. **DO NOT** add a `trizel.ai` route to Dev or QA — that would defeat the env-isolation goal (D-09).
6. After plan 49-05 Task 5 (post-cutover): **retire** the `trizel.ai` Resend inbound route from any Dev/QA Vercel deploys per D-09. Prod's `trizel.ai` route is the only `trizel.ai` route that remains. The current Resend webhook list already has only ONE `trizel.ai` route (→ `https://www.trizel.ai/api/email/ingest`, prod-targeted) — nothing to retire in this case. No dual-domain grace period for Dev/QA (internal-tester envs; no long-tail user-saved addresses).

Verify the route is live by checking the Resend dashboard's webhook log for a successful test send (Section 4.1).

---

## Section 3 — Vercel Environment Variables

In Vercel → Project Settings → Environment Variables, for **EACH** environment enter all 5 email-related vars below. The committed `apps/web/.env.*` files (plan 49-01) carry the non-secret values for repo discoverability; Vercel is the runtime source of truth.

| Var                              | Production                       | Preview                                      | Development                                  | QA Custom Env                                |
| -------------------------------- | -------------------------------- | -------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` | `trizel.ai`                      | `mail.dev.trizel.ai`                         | `mail.dev.trizel.ai`                         | `mail.qa.trizel.ai`                          |
| `EMAIL_SENDER`                   | `noreply@trizel.ai`              | `noreply@dev.trizel.ai`                      | `noreply@dev.trizel.ai`                      | `noreply@qa.trizel.ai`                       |
| `EMAIL_FROM`                     | `Trizel <noreply@trizel.ai>`     | `Trizel <noreply@dev.trizel.ai>`             | `Trizel <noreply@dev.trizel.ai>`             | `Trizel <noreply@qa.trizel.ai>`              |
| `EMAIL_REPLY_TO`                 | `support@trizel.ai`              | `support@dev.trizel.ai`                      | `support@dev.trizel.ai`                      | `support@qa.trizel.ai`                       |
| `SUPPORT_EMAIL`                  | `support@trizel.ai`              | `support@dev.trizel.ai`                      | `support@dev.trizel.ai`                      | `support@qa.trizel.ai`                       |

Cross-reference these against the committed `apps/web/.env.*` files (plan 49-01) for consistency. The committed `.env.qa` is documentation only; it does NOT feed Vercel.

Additionally confirm the **existing** `NEXT_RESEND_WEBHOOK_SECRET` carries the per-route value from Section 2 (Resend issues one secret per inbound route — Dev value differs from QA value differs from Prod value).

> **Important — `apps/web/.env.qa` is documentation only.** Next.js does NOT auto-load `.env.qa` (NODE_ENV whitelist is `production`/`development`/`test` only). QA deploys run with `NODE_ENV=production` on Vercel and the runtime source of truth for QA values is the Vercel Custom Environment "qa". Drift between the repo file and the Vercel UI is a hazard — when you update `.env.qa` in the repo, **also update Vercel.** (See Pitfall 1 in Section 6.)

> **Important — `NEXT_PUBLIC_*` is build-time inlined.** After changing `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` in Vercel, you MUST trigger a redeploy for the new value to take effect in the client bundle. Just saving the var in the UI is not enough. (See Pitfall 4 in Section 6.)

> **Vercel plan check.** If the Trizel project is on the Hobby plan, Custom Environments are not available — QA env vars must live in a Preview deployment with branch-tracking (e.g., on a `qa/*` branch namespace). Pro plan supports 1 Custom Environment; Enterprise supports 12 (per RESEARCH.md A3). Confirm the project's tier before configuring "QA Custom Env"; if Hobby, substitute "Preview (qa/* branch)" everywhere in this section.

---

## Section 4 — Manual UAT Send Sequence

Execute these in order. Each step gates the next.

### 4.1 Pre-deploy smoke test — BEFORE Phase 49 code merges

Proves DNS + Resend route the new subdomain to the existing handler. The webhook regex in `apps/web/app/api/email/ingest/route.ts:362` is domain-agnostic — this test passes without any source-code change.

1. From a personal Gmail / Outlook (NOT the Trizel-AI service account), send an email with a small PDF attachment to:
   - `invoices+test-route-49@mail.dev.trizel.ai` — Subject: `Phase 49 smoke test — dev`
2. Within 1-2 minutes, query the dev Supabase:
   ```sql
   SELECT id, recipient, account_id, created_at
   FROM incoming_emails
   WHERE recipient LIKE 'invoices+test-route-49%'
   ORDER BY created_at DESC
   LIMIT 5;
   ```
3. Confirm a row exists with the matching `recipient` value.
4. Repeat for QA: send to `invoices+test-route-49@mail.qa.trizel.ai`, query the QA Supabase, confirm row.

If the row does NOT appear:

- Resend dashboard → Logs → look for the inbound delivery attempt.
- 401 from webhook → `NEXT_RESEND_WEBHOOK_SECRET` in Vercel does NOT match the Resend webhook's signing secret. Re-do Section 2 step 3 / 4.
- "MX lookup failed" / no inbound logged → DNS hasn't propagated. Wait 5 minutes; re-run `dig`.
- Row exists but `account_id` IS NULL → slug doesn't resolve to a known account in the target Supabase. Pick a different slug or insert a test account.

### 4.2 Post-deploy UAT — AFTER plans 49-03 + 49-04 merged and deployed

Use a real account slug (`lovisa` in dev, the QA test slug, the real prod slug).

1. Send a PDF attachment to `invoices+lovisa@mail.dev.trizel.ai` from a personal Gmail. Verify a row in dev `incoming_emails` AND that the existing `process-incoming-emails` edge function downstream processes it into an `invoices` row.
2. Send to `shipment+lovisa@mail.dev.trizel.ai`. Verify the shipment ingestion path picks it up (`apps/web/app/api/email/ingest/route.ts:362` parses `+slug@` regardless of prefix).
3. Repeat both for `mail.qa.trizel.ai` (against the QA Supabase).
4. Repeat both for `trizel.ai` (prod — sanity-check that prod is unaffected).
5. Paste evidence (Supabase row screenshots or `psql` query output) into `49-UAT.md`.

### 4.3 Retire legacy routes — Task 5 of plan 49-05

After 4.2 passes, **delete** the `trizel.ai` Resend inbound routes that point to Dev or QA Vercel deploys. Keep the prod-targeted `trizel.ai` route.

Verify post-retire: send to `invoices+test-route-49-post@trizel.ai`. Row should land in PROD `incoming_emails` ONLY (not Dev, not QA).

This enforces D-09 — no dual-domain grace period in Dev/QA. Internal-tester environments have no long-tail user-saved addresses, so cutover is clean.

---

## Section 5 — Rollback

The cutover is designed for zero-downtime; rollback follows one of two paths depending on what failed.

### 5.1 Ops-only rollback (DNS / Resend / Vercel env issue)

Symptoms: smoke test fails (Section 4.1 row never appears, or `process-incoming-emails` errors), but Phase 49 code is not yet merged.

1. In Resend, delete the newly-added inbound routes for `mail.dev.trizel.ai` and `mail.qa.trizel.ai`.
2. In Cloudflare, the new DNS records can stay — they are inert without the Resend routes.
3. No code revert needed. Reopen plan 49-05 with the failure diagnostic.

### 5.2 Code rollback (Zod validation breaks build or runtime)

Symptoms: A Vercel deploy fails the build with a `ZodError` referencing `EMAIL_SENDER` / `EMAIL_FROM` / `SUPPORT_EMAIL` / `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`.

**Preferred fix (90% case):** Add the missing env var to the failing Vercel environment and trigger a redeploy. Build will succeed in seconds. This is almost always the answer — the Zod validators in plan 49-04 are strict by design (D-03 hard-fail) so a missing var in any of the 4 Vercel envs fails the build until the env is filled in.

**Full revert (rare):** If the Zod validators themselves are broken (regex too strict, wrong required_error message, etc.):

1. `git revert` the merge commits for plans 49-02, 49-03, 49-04.
2. Keep plan 49-01 (env file additions) — they are inert without the code.
3. Keep all DNS and Resend configuration — they are decoupled from code.

> **DO NOT** partially-rollback by reverting only the env-file commits (plan 49-01) without reverting the code (plans 49-02, 49-03, 49-04). The Zod `.parse(process.env.X)` introduced in plan 49-04 runs at **module load** — it crashes boot if the env vars are no longer set anywhere. Either roll back BOTH the env-file commits and the code commits together, or pick the env-files-only path (i.e., do nothing to the source code and just add the missing env var in Vercel). (See Pitfall 3 in Section 6 for the build-failure mechanic.)

### 5.3 Deploy ordering reminder (D-08)

DNS + Resend routes deploy FIRST, code deploys SECOND. The webhook regex in `apps/web/app/api/email/ingest/route.ts:362` is domain-agnostic — the new subdomains route to the existing handler before any code ships. That gives a clean rollback path: if the new subdomains misbehave, delete the Resend routes without ever needing a code revert. The rollback paths above assume this ordering was followed.

### 5.4 DNS rollback

DNS records for the new subdomains can stay indefinitely — they are inert if no Resend route exists for them. No need to delete records after a rollback.

---

## Section 6 — Common Pitfalls (from RESEARCH.md §"Common Pitfalls")

Read these before executing Section 1-5. Each pitfall is a footgun that has bitten operators in a comparable Resend + Next.js + Vercel setup.

1. **`NODE_ENV=qa` does NOT auto-load `.env.qa`.** Next.js's `NODE_ENV` whitelist is `production`/`development`/`test`. QA deploys run with `NODE_ENV=production` and pull QA values from the Vercel Custom Environment "qa". `.env.qa` in the repo is documentation only. Warning sign: a QA deploy that "boots fine" but renders the mailbox placeholder as `invoices+slug@trizel.ai` instead of `invoices+slug@mail.qa.trizel.ai` — cross-check the Vercel UI value for `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`.

2. **Forgetting to add the new var to `turbo.json` `globalEnv`** causes Turborepo to serve stale cached builds when the env value changes. Plan 49-01 already added 5 vars (`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET`). Verify with `grep -q "NEXT_PUBLIC_EMAIL_INGEST_DOMAIN" turbo.json` before deploying.

3. **Module-load Zod `.parse(process.env.X)` crashes the BUILD, not just the runtime.** If `EMAIL_SENDER` is unset in any Vercel environment, that environment's `next build` step fails with a `ZodError`. Mitigation: enter ALL 5 env vars in ALL 4 Vercel environments BEFORE plans 49-03 / 49-04 merge. Warning sign: a Vercel deploy that fails build with a `ZodError` referencing one of the 5 vars — add the missing var in Vercel UI and redeploy (recoverable in seconds).

4. **`NEXT_PUBLIC_*` is build-time inlined; runtime changes don't take effect until redeploy.** After updating `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` in the Vercel UI, **trigger a redeploy** for the new value to land in the client bundle. The value was inlined at the previous build, so until you redeploy, the client still sees the old domain.

5. **Resend webhook signing secret rotation requires Vercel update.** Rotating the secret in Resend without updating `NEXT_RESEND_WEBHOOK_SECRET` in Vercel will cause all inbound emails to 401 silently (the request reaches `/api/email/ingest` but signature verification at `route.ts:192-258` rejects it). Always rotate as a pair: Resend rotate → copy new secret → update Vercel env → redeploy/restart so the new secret takes effect on the next cold start.

6. **`partner-actions.ts:108` and `team-accounts/.../partners/invite/route.ts:127` use `noreply@example.com`, NOT `noreply@trizel.ai`.** A plain `grep 'trizel.ai'` of the codebase will NOT catch these. Plan 49-04 / Task 4 included them by line number; if a future audit runs, search for `noreply@example.com` and `noreply@` literals as well as `trizel.ai`.

---

## Section 7 — Acceptance Evidence for 49-05-SUMMARY

Plan 49-05 (the ops plan) should paste the following into its SUMMARY:

- `dig +short MX mail.dev.trizel.ai` output
- `dig +short MX mail.qa.trizel.ai` output
- Resend route IDs for both new subdomains
- Vercel env-var screenshot or text confirmation for all 4 environments (Production, Preview, Development, QA Custom Env)
- Smoke-test SQL row counts (Section 4.1 + 4.2)
- Deleted Resend route IDs (Section 4.3)

The full audit trail lives in 49-05-SUMMARY.md per the threat-model mitigation T-49-16 (Repudiation — runbook execution audit trail).

---

*Phase: 49-email-ingestion-domain-env-specific-subdomains*
*Runbook authored: 2026-05-23*
*Last touched: 2026-05-24 — pivoted mailbox domain from `dev.trizel.ai` / `qa.trizel.ai` to `mail.dev.trizel.ai` / `mail.qa.trizel.ai` due to CNAME conflict on the dev/qa subdomain apex (Resend showed "conflicting MX records"; root cause was the existing Vercel CNAME at those names).*
