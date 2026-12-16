# Feedback Button v2 — Research

**Date:** 2026-04-09
**Branch:** feat/feedback-button-v2
**Scope:** research only — no code written

---

## 1. V1 Root Cause: "Failed to save the issue"

The server action `submitFeedbackAction` at `apps/web/app/home/_lib/server/feedback-actions.ts:46` catches any thrown error and re-throws `new Error('Failed to submit feedback')` — swallowing the original message. The client toast at `apps/web/app/home/_components/feedback-button.tsx:103` then shows a generic "Failed to submit feedback" string. So the visible error tells us nothing; the real failure is hidden in logs.

**Most likely real causes (in order of probability):**

1. **Env gate on the *server* side.** `github-issue.service.ts:23-27` requires `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to be set, AND at `:31` it only accepts `'qa'` or falls through to the development branch. If the var is unset in the running env (or set to `production`/`preview`), the `labels` are still built but the guard at `:23` throws "Missing required environment variable". Confirm by checking Vercel env for the target deployment.
2. **Missing GitHub secrets.** `GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME` check at `:17`. If any is missing in the deployed env, throws immediately. The client sees only the generic message.
3. **Token scope / 403.** If `GITHUB_TOKEN` is a fine-grained PAT lacking `issues:write` on the target repo, `fetch` at `:44` returns 403 and the error bubbles through. The response body is included in `github-issue.service.ts:60-62` but then re-wrapped by feedback-actions.ts.
4. **enhanceAction schema mismatch is NOT the bug** — schema (`SubmitFeedbackSchema`) and client payload at `feedback-button.tsx:90-97` match; `pageUrl` is built as `window.location.href` which is a valid URL.

**Fix for v2:** (a) remove the env gate — CONTEXT says button renders everywhere; (b) validate all three GitHub env vars with *named* errors; (c) server action should return `{ success, error, issueUrl? }` instead of throwing, preserving the underlying message + HTTP status for the toast. No more generic re-wrapping.

---

## 2. html2canvas

**Not installed as a direct dep.** Verified via `grep html2canvas apps/web/package.json` → no match. A search across all `package.json` files in the monorepo returns nothing. It appears in `pnpm-lock.yaml:6813` only as a **transitive** dep (likely from jsPDF or a Shadcn chart lib). CONTEXT.md claim "already installed" is incorrect.

**Action:** executor must run `pnpm --filter web add html2canvas` and add `@types/html2canvas` (html2canvas 1.4.1 ships its own types, so no separate @types package needed).

**SSR pitfalls:**
- html2canvas references `window` and `document` at import time → must be `'use client'` only. The feedback button is already a client component, so a top-level static import is safe *within the component file*, but safer to dynamic-import inside the click handler: `const { default: html2canvas } = await import('html2canvas')`. This also keeps it out of the initial bundle (~45KB gzipped).
- Capture must happen **before** the dialog opens (CONTEXT decision), otherwise the dialog overlay ends up in the screenshot.
- Known issue: CSS `oklch()` colors (Tailwind v4 default palette) are not parsed by html2canvas 1.4.1 and throw. Mitigation: wrap the call in try/catch and degrade gracefully (CONTEXT already requires this). There is a fork `html2canvas-pro` that handles oklch, but it's out of scope per CONTEXT.

---

## 3. GitHub API approach

Current service (`github-issue.service.ts:44-56`) uses **native `fetch`** with `Authorization: Bearer ${token}`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`. No `@octokit/rest` dependency anywhere in the repo. Stay with native fetch (CONTEXT discretion prefers this).

**Add comment endpoint:**
```
POST https://api.github.com/repos/{owner}/{repo}/issues/{issue_number}/comments
Body: { "body": "![screenshot](data:image/jpeg;base64,...)" }
```
Same headers. Do this **after** the issue is created, using `json.number` from the issue response. Wrap in its own try/catch so a comment failure does NOT fail the whole submission — log and continue.

---

## 4. JPEG compression + GitHub body limits

- `canvas.toDataURL('image/jpeg', 0.7)` is correct. Returns `data:image/jpeg;base64,<...>`.
- **Size estimate:** 1280 × ~800 viewport JPEG @ q=0.7 typically lands at 80–200 KB binary, which is ~110–275 KB base64. Worst realistic case ~400 KB.
- **GitHub comment body limit:** 65,536 characters (`65_536`). A 200 KB base64 string is ~200,000 chars → **exceeds the limit**.
- **This invalidates the "embed as data URI in comment markdown" plan.** Options:
  1. Downscale harder (max-width 800px, q=0.6) — typically lands at 30–60 KB base64 ~45–80k chars, **still borderline**.
  2. Use GitHub's image upload via the issue body — GitHub web UI uploads to `user-attachments`, but that endpoint is **not public API**.
  3. **Recommended:** upload as a base64 blob via the **GitHub contents API** to a dedicated path in the repo (e.g. `.uat-screenshots/issue-{n}.jpg`), then reference the raw URL in the comment. Requires `contents:write` on the token. OR
  4. Skip embedding and just attach a truncated note "(screenshot omitted — exceeds 64KB)". Keep capture for smaller screens.
  5. Simpler fallback: aggressively downscale to 800px wide @ q=0.5 AND guard — if base64 length > 60000, drop the screenshot and log.

**Recommendation for executor:** implement option 5 (downscale + guard + drop-if-too-big) as the minimum viable path. Flag this as a known limitation in the PR description. Option 3 is out of scope per CONTEXT ("No new env vars / no Supabase bucket") but does not require new envs — reuses `GITHUB_TOKEN`. Planner should decide.

---

## 5. User role lookup

Schema confirms the table: `public.accounts_memberships` (`apps/web/supabase/schemas/05-memberships.sql:10-22`) with PK `(user_id, account_id)` and column `account_role varchar(50)`.

From a server action, after `enhanceAction` provides the authenticated `user`:

```ts
const client = getSupabaseServerClient();
// resolve account_id from slug first (data.accountSlug is a slug, not an id)
const { data: account } = await client
  .from('accounts')
  .select('id')
  .eq('slug', data.accountSlug)
  .maybeSingle();

if (account) {
  const { data: membership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('user_id', user.id)
    .eq('account_id', account.id)
    .maybeSingle();
  userRole = membership?.account_role ?? 'Unknown';
}
```

RLS on `accounts_memberships` (schemas/05-memberships.sql:250-260) allows a user to read their own rows, so the standard server client works — no admin client needed.

**Edge case:** personal account routes (`apps/web/app/home/(user)/layout.tsx:61,89`) pass no `accountSlug`. Fall back to `'Unknown'` without querying.

---

## 6. Notion sync workflow

File: `.github/workflows/notion-sync.yml`. Uses `actions/github-script@v7` and raw `fetch` against `https://api.notion.com/v1/pages` (no Notion MCP). Labels are parsed at line 19: `const labels = context.payload.issue.labels.map(l => l.name);` then matched by `labels.includes('...')` checks for source (L26-30), type (L33-40), priority (L43-50).

**Injection points for v2:**
- **Module label → title prefix.** After L19, scan for a label matching `^module:(.+)$`, capture the slug, map to a display name via a small lookup object (`rate-cards` → `Rate Cards`, etc.), and prepend `[Rate Cards] ` to `issueTitle` before it's used at L56.
- **Severity label → Notion Severity select, OR title prefix fallback.** Scan for `^severity:(.+)$`. Notion's API returns 400 if you write to a select property that doesn't exist, which would fail the whole sync. Two options:
  1. Try with Severity, catch the 400, retry without it + prepend `[SEV:critical]` to title. Adds complexity.
  2. **Recommended:** always prepend `[SEV:{level}] ` to the title (combined with module prefix → `[Rate Cards][SEV:high] Original title`). Simpler, no branching, satisfies CONTEXT graceful-degradation requirement.
- All existing label→property mappings (Source, Type, Priority) at L26-50 stay untouched.

---

## 7. Mount points — confirmed

Two files, four mounts:

| File | Line | Props passed |
|---|---|---|
| `apps/web/app/home/[account]/layout.tsx` | **146** (sidebar layout) | `userName`, `userEmail`, `accountSlug={account}`, `accountType` |
| `apps/web/app/home/[account]/layout.tsx` | **199** (header layout) | same four props |
| `apps/web/app/home/(user)/layout.tsx` | **61** (sidebar layout) | `userName`, `userEmail` only (no slug/type) |
| `apps/web/app/home/(user)/layout.tsx` | **89** (header layout) | same two props |

CONTEXT line numbers (146/199/61/89) are all accurate. No changes required to mount sites — new form fields are captured inside the dialog, not from props.

**Note:** `userName` is derived at every mount as `workspace.user.user_metadata?.name ?? workspace.user.email.split('@')[0]` — duplicated code, but leaving as-is is fine.

---

## 8. Other pitfalls

- **Zod version.** Repo uses `z.string().email()`, `.url()`, `.enum().default()`, and `z.output<>` — all v3 API. Confirm with `grep "\"zod\"" apps/web/package.json` before editing schema. `enhanceAction`'s schema option expects a v3 ZodSchema; if you pull v4 syntax (e.g. `z.email()` top-level), it will break.
- **enhanceAction return type.** Current action throws on error. Switching to `{ success, error, issueUrl? }` is fine but requires client to stop relying on `toast.promise`'s throw-based error path. Use manual toast after awaiting the result object.
- **`react-hook-form` defaults + zod defaults.** Current form uses `.default('bug')` in the schema + `defaultValues: { type: 'bug' }`. When adding new *required* fields `module` and `severity` without defaults, executor must provide `defaultValues` for them (e.g. empty string) or `zodResolver` will mark the form invalid before first render.
- **Test IDs.** Codebase convention is `data-test` (not `data-testid`) — confirmed in `feedback-button.tsx:124,163,185,218,252,275` and `verify-otp-form.tsx`. Preserve this.
- **Tailwind v4 `oklch`** — see §2, affects html2canvas capture quality/failure rate.
- **`'server-only'` import** at `github-issue.service.ts:1` must stay — prevents the service from being bundled client-side.
- **Client-side env var** `NEXT_PUBLIC_SENTRY_ENVIRONMENT` is currently used *both* client-side (`feedback-button.tsx:54`, to be removed) *and* server-side (`github-issue.service.ts:15,83`). Server-side usage stays — it's used to build environment labels, not as a gate. Remove the gate, keep the label logic.
- **Breadcrumbs `FormDescription`** — Shadcn form component, already imported elsewhere; safe to use for hint text on new fields.

---

## File references (absolute)

- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/_components/feedback-button.tsx`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/_lib/schemas/feedback.schema.ts`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/_lib/server/feedback-actions.ts`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/_lib/server/github-issue.service.ts`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/[account]/layout.tsx`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/(user)/layout.tsx`
- `/Users/vjvihsy/claude-projects/trizel-ai/.github/workflows/notion-sync.yml`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/schemas/05-memberships.sql`
