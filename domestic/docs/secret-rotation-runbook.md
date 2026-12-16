# Secret Rotation Runbook

**Task:** AT-WEBQ-001 (SEC-02)
**Status:** Ready to execute
**Trigger:** `BLK-06` · a live Gemini API key is committed in `apps/web/start-supabase-with-env.sh` in the `trizel-ai-develop` repository, confirmed present in git history as of the 22-Aug schema-blueprint pass (`04-readiness-and-gaps.md` §"BLK-06", `06-platform-architecture.md` §4.3).

## The one rule that governs this whole document

**Deleting the key from the file does not rotate it.** The key is already in git history · every commit that ever contained it still contains it, reachable by anyone with clone access, forever, regardless of what the current file says. `06-platform-architecture.md` §4.3 states this directly: *"The key is in git history. Removing the file does not remove the key. Rotation is mandatory."*

A rotation is only complete when:
1. A **new** credential exists,
2. every runtime that used the old credential has been repointed to the new one and verified working,
3. the **old** credential has been explicitly revoked at the provider, and
4. a live call using the old credential is confirmed to fail with `401`/`403`.

Steps 1–2 without steps 3–4 leave a live, working credential sitting in public/private git history. Do not treat this task as done until step 4 has been observed and recorded.

Purging the key out of git history itself (`git filter-repo` / BFG, force-push, coordinate every clone) is a **separate, higher-risk operation** · it rewrites shared history. It is not covered by this runbook and should not be attempted without an explicit founder decision, because it can break every other clone of the repository. Once the key is rotated, the stale value in history is a dead credential, not a live one · lower urgency, but still worth a founder decision on whether/when to purge.

---

## Part A · Gemini API key rotation (the live incident, `BLK-06`)

Owner note: the founder holds the Google account this key lives under. Steps marked **[FOUNDER]** must be performed by the founder or someone the founder has explicitly delegated Google-account access to. Steps marked **[ENGINEERING]** are runtime/config work that does not require the Google account.

1. **[FOUNDER] Sign in to Google AI Studio** (or Google Cloud Console, whichever surface issued the current key) with the account that owns the Trizel Gemini project.
2. **[FOUNDER] Create a new API key** in that project. Do not reuse or "regenerate" the existing key in place · create a distinct new key so the old one keeps working until you explicitly revoke it in step 8. This is what makes a zero-downtime cutover possible.
3. **[ENGINEERING] Stage the new key in the managed secret store**, not in any repository file. Per the runtime targets identified in the codebase (see `docs/external-services-register.md` for the full inventory):
   - **Vercel** (web app runtime): `vercel env add GEMINI_API_KEY production` (repeat for `NEXT_GEMINI_API_KEY` / `SUPABASE_GEMINI_API_KEY` if the app reads more than one env var name · confirm which names `apps/web/start-supabase-with-env.sh` and the two edge functions actually consume before assuming there is only one).
   - **Supabase Edge Functions** (`process-invoice`, `process-incoming-emails`): `supabase secrets set GEMINI_API_KEY=<new-key> --project-ref <project-ref>`.
   - Any local `.env*` files developers use for the same variable name should be updated by each developer individually · do not commit the new key into any `.env.example`-style file either.
4. **[ENGINEERING] Swap runtime config to the new key.** Deploy/redeploy so the Vercel functions and the two Supabase edge functions pick up the new secret. Confirm via each platform's dashboard (or `vercel env ls` / `supabase secrets list`) that the new value is the one actually live · do not assume a `set` command took effect without checking.
5. **[ENGINEERING] Verify the new key works with a live call.** Issue a minimal `generateContent` request against the Gemini REST endpoint using the new key and confirm a `200` with a real completion, e.g.:
   ```
   curl -s -o /dev/null -w "%{http_code}\n" \
     "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=<NEW_KEY>" \
     -H "Content-Type: application/json" \
     -d '{"contents":[{"parts":[{"text":"ping"}]}]}'
   ```
   Confirm `200`. Also exercise the two real code paths end-to-end if practical · run `process-invoice` against a test PDF and `process-incoming-emails` against a test attachment · since a bare `curl` success does not prove the app is actually reading the new env var name correctly.
6. **[ENGINEERING] Watch for a short overlap window.** Leave both keys live for as long as it takes to confirm every consumer (web cron jobs, both edge functions, any in-flight per-account BYOK fallback path) is calling successfully on the new key. Check Sentry/Grafana for any Gemini-call error spike during the cutover.
7. **[FOUNDER] Revoke the old key** in Google AI Studio / Cloud Console once step 6 is confirmed clean.
8. **[ENGINEERING] Confirm the old key is dead.** Re-run the same `curl` from step 5 with the **old** key value and confirm it now returns `401` or `403`, not `200`. Record the response code and timestamp · this is the evidence that closes `BLK-06`, not the revoke click itself.
9. **[ENGINEERING] Remove the old key from every file that still has it**, including `apps/web/start-supabase-with-env.sh` and any local `.env` files, and confirm the repository's current working tree no longer contains the plaintext value anywhere (`grep -r` for the key prefix across the tree, not just the one known file · there is no verified inventory of every place it may have been copied).
10. **[ENGINEERING] Log the rotation**: date/time, who performed each step, the `curl` evidence from steps 5 and 8, and a note that the git-history purge decision (see "the one rule" above) is still open and owned by the founder.

---

## Part B · Generic rotation template (other secret classes)

Use this shape for any credential rotation on this program: **Supabase service role key, Vercel deployment token, Stripe secret key, Resend API key, Azure Storage connection string/SAS**, and any other secret listed in `docs/external-services-register.md`.

| # | Step | Who |
|---|---|---|
| 1 | Create a new credential at the provider without disabling the old one | Account owner (see the named owner per service in `external-services-register.md`) |
| 2 | Stage the new credential in the managed secret store for every environment that needs it (production, staging/UAT if one exists · `06-platform-architecture.md` §7 notes a staging environment is currently `UNKNOWN`) (since TRZ-081 staging is the `qa` environment, project `trizel-staging`: `docs/runbooks/environments.md`) | Engineering |
| 3 | Swap runtime config for every consumer of the credential · enumerate all of them first; a credential used in one place only is the easy case, one used in three places (app + cron + edge function, for example) is where rotations silently miss a consumer | Engineering |
| 4 | Verify the new credential with a real call specific to that service (see the "connection-test method" column in `external-services-register.md` for the per-service test) | Engineering |
| 5 | Hold both credentials live only as long as needed to confirm every consumer is clean | Engineering |
| 6 | Revoke the old credential at the provider | Account owner |
| 7 | Confirm the old credential now fails (401/403, or the provider's equivalent) with the same test used in step 4 | Engineering |
| 8 | Scrub the old value from any file, `.env`, or config still holding it, and log the rotation with evidence | Engineering |

### Service-specific notes

- **Supabase service role key** · this key bypasses RLS. Treat rotation as higher-urgency than an anon key. Verify with a service-role query against a table with RLS enabled, confirming it still succeeds after the swap, then confirm the *old* key's service-role calls fail post-revoke.
- **Vercel token** · used for CI/CD deploys. Verify with `vercel whoami --token <new-token>` or a scripted deploy dry-run before revoking the old one, so a broken deploy pipeline is caught before it blocks a release.
- **Stripe** · Stripe supports **key rolling** natively (create new restricted/secret key, the old one keeps working until you explicitly delete it) · this is the same overlap-window pattern as Part A, use it rather than deleting first. Verify with a test-mode API call before touching production keys.
- **Resend** · verify with a call to Resend's API-key-scoped endpoint (e.g. list domains) rather than sending a live email, to avoid noise in the send log during the test.
- **Azure Blob (dev DB backup job)** · `docs/infra/01-devops.md` in the reference export shows this credential backs the `db-backup-dev.yml` workflow (`pg_dump` → Azure Blob, twice daily). Verify by confirming the next scheduled backup run completes with the new credential before revoking the old connection string/SAS token · do not revoke mid-window and risk a missed backup.

---

## Boundary

This runbook does not decide **which managed secret store** the program adopts (Vercel/Supabase/GitHub Actions native secrets vs. a dedicated vault product) · that choice is not one of the open client questions (`Q-04`..`Q-12`) but it is also not decided in the read spec docs, and is out of scope for this task. `docs/external-services-register.md` records the interim location per service as verified in the reference repo today.
