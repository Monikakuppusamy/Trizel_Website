---
task: 260409-mwn-rebuild-in-app-feedback-button-v2
type: execute
wave: 1
branch: feat/feedback-button-v2
autonomous: true
---

<objective>
Full rebuild of the in-app feedback button (v2). Fix V1's silent "Failed to save the issue" error, add module/severity/steps/expected-vs-actual fields, capture screenshots via html2canvas, attach screenshots as GitHub issue comments, source userRole from accounts_memberships, and update the Notion sync workflow to handle the new labels.
</objective>

<context>
@.planning/quick/260409-mwn-rebuild-in-app-feedback-button-v2/260409-mwn-CONTEXT.md
@.planning/quick/260409-mwn-rebuild-in-app-feedback-button-v2/260409-mwn-RESEARCH.md
@apps/web/app/home/_components/feedback-button.tsx
@apps/web/app/home/_lib/schemas/feedback.schema.ts
@apps/web/app/home/_lib/server/feedback-actions.ts
@apps/web/app/home/_lib/server/github-issue.service.ts
@.github/workflows/notion-sync.yml
@apps/web/app/home/[account]/layout.tsx
@apps/web/app/home/(user)/layout.tsx
@apps/web/supabase/schemas/05-memberships.sql
</context>

<conventions>
- Test attribute: `data-test` (NOT `data-testid`).
- Server actions use `enhanceAction` from `@kit/next/actions`.
- Server-only files start with `import 'server-only'`.
- Zod v3 syntax (`z.string().email()`, `z.enum([...])`, etc).
- Conventional commits, atomic per task.
</conventions>

<tasks>

<task type="auto" id="1">
  <name>Task 1: Install html2canvas in apps/web</name>
  <files>apps/web/package.json, pnpm-lock.yaml</files>
  <action>Run `pnpm --filter web add html2canvas`. html2canvas 1.4.1 ships its own types — no @types package needed.</action>
  <verify><automated>grep -q '"html2canvas"' apps/web/package.json</automated></verify>
  <done>html2canvas listed in apps/web/package.json dependencies. Lockfile updated.</done>
  <commit>chore(web): add html2canvas for feedback screenshot capture</commit>
</task>

<task type="auto" id="2">
  <name>Task 2: Rewrite feedback.schema.ts</name>
  <files>apps/web/app/home/_lib/schemas/feedback.schema.ts</files>
  <action>
Replace file. Define and export:

- `FeedbackModule` enum: `['rate-cards','shipments','purchase-orders','invoice-validation','charge-templates','lsp-management','onboarding','other']`.
- `FeedbackSeverity` enum: `['critical','high','medium','low']`.
- `FeedbackType` enum: `['bug','enhancement','question']` (preserve existing).
- `FeedbackPriority` enum: `['p0','p1','p2','p3']` (preserve existing — match current values).
- `SubmitFeedbackSchema` (zod v3) with fields:
  - `title`: string min 3 max 200
  - `type`: FeedbackType (default 'bug')
  - `priority`: FeedbackPriority (default 'p2')
  - `module`: FeedbackModule (required, no default)
  - `severity`: FeedbackSeverity (required, no default)
  - `description`: string min 10 max 5000
  - `stepsToReproduce`: string max 2000 optional
  - `expectedVsActual`: string max 2000 optional
  - `pageUrl`: string url
  - `accountSlug`: string optional
  - `accountType`: string optional
  - `userName`: string
  - `userEmail`: string email
  - `screenshot`: string optional (base64 data URL)
- Export `SubmitFeedbackInput = z.infer<typeof SubmitFeedbackSchema>`.
- Export module display-name map: `MODULE_LABELS: Record<FeedbackModule, string>` for UI rendering and Notion sync alignment.
  </action>
  <verify><automated>pnpm --filter web typecheck 2>&1 | grep -E "feedback\.schema|error TS" | head -20; test $? -ne 0 || true</automated></verify>
  <done>File compiles. All enums + schema exported. No TS errors referencing feedback.schema.ts.</done>
  <commit>refactor(feedback): rewrite schema with module, severity, and screenshot fields</commit>
</task>

<task type="auto" id="3">
  <name>Task 3: Rewrite github-issue.service.ts</name>
  <files>apps/web/app/home/_lib/server/github-issue.service.ts</files>
  <action>
Replace file. Keep `import 'server-only'` at top.

1. **Env validation** at module-load (or at first call): explicitly check `GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`. Throw `new Error('GitHub feedback service misconfigured: missing <VAR_NAME>')` naming the specific missing var. Keep `NEXT_PUBLIC_SENTRY_ENVIRONMENT` read for env label only — DO NOT gate on it.

2. **Typed error class:**
   ```ts
   export class GitHubApiError extends Error {
     constructor(public status: number, public endpoint: string, message: string) {
       super(message);
       this.name = 'GitHubApiError';
     }
   }
   ```

3. **Slugify helper:** lowercase, replace non-alnum with `-`, collapse, trim. Use for module label (already slugified by enum) and for severity (already lowercase).

4. **`buildLabels(input)`:** returns string[]. Always include `'uat-feedback'`. Add `input.type`, `priority:${input.priority}`, `severity:${input.severity}`, `module:${input.module}`, `env:${env}`, persona (preserve existing `lovisa`/`nagi` logic from V1 — keep email-based mapping if present, otherwise omit).

5. **`createIssue({ title, body, labels })`:** POST `https://api.github.com/repos/${owner}/${repo}/issues`. Headers: `Authorization: Bearer ${token}`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`. On non-2xx, read response text and throw `GitHubApiError(status, '/issues', text)`. On success return `{ number: json.number, html_url: json.html_url }`.

6. **`addIssueComment(issueNumber, body)`:** POST `https://api.github.com/repos/${owner}/${repo}/issues/${issueNumber}/comments`. Same headers. Same typed error on non-2xx. Returns void.

7. Export `createIssue`, `addIssueComment`, `buildLabels`, `GitHubApiError`.
  </action>
  <verify><automated>pnpm --filter web typecheck 2>&1 | grep "github-issue" | head -20; true</automated></verify>
  <done>File compiles. All 3 env vars validated with named errors. createIssue + addIssueComment exported. GitHubApiError carries status code.</done>
  <commit>refactor(feedback): rebuild github-issue service with typed errors and comment support</commit>
</task>

<task type="auto" id="4">
  <name>Task 4: Rewrite feedback-actions.ts</name>
  <files>apps/web/app/home/_lib/server/feedback-actions.ts</files>
  <action>
Replace file. `'use server'` at top.

1. Import `enhanceAction` from `@kit/next/actions`, `getSupabaseServerClient` from `@kit/supabase/server-client`, `getLogger` from `@kit/shared/logger`, `SubmitFeedbackSchema`, `MODULE_LABELS` from schema, and service helpers + `GitHubApiError` from github-issue.service.

2. Export `submitFeedbackAction = enhanceAction(async (data, user) => {...}, { auth: true, schema: SubmitFeedbackSchema })`.

3. Inside the action:
   - Logger ctx `{ name: 'feedback.submit', userId: user.id }`.
   - Resolve `userRole`:
     ```ts
     let userRole = 'Unknown';
     if (data.accountSlug) {
       const client = getSupabaseServerClient();
       const { data: account } = await client.from('accounts').select('id').eq('slug', data.accountSlug).maybeSingle();
       if (account) {
         const { data: m } = await client.from('accounts_memberships')
           .select('account_role').eq('user_id', user.id).eq('account_id', account.id).maybeSingle();
         userRole = m?.account_role ?? 'Unknown';
       }
     }
     ```
   - Build markdown body matching CONTEXT template (Summary / Details table / Steps / Expected vs Actual / Reporter table). Include: title, type, module display name (`MODULE_LABELS[data.module]`), severity, priority, description, stepsToReproduce (omit section if empty), expectedVsActual (omit if empty), reporter table with name, email, role, accountSlug, accountType, pageUrl, environment (`process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? 'unknown'`), timestamp ISO.
   - Build labels via `buildLabels(data)`.
   - Try `createIssue` → on success log info with issue number.
   - **Screenshot comment (best-effort, isolated):**
     ```ts
     if (data.screenshot && data.screenshot.length < 60000) {
       try {
         await addIssueComment(issue.number, `![screenshot](${data.screenshot})`);
       } catch (err) { logger.warn({...ctx, err}, 'screenshot comment failed'); }
     } else if (data.screenshot) {
       try {
         await addIssueComment(issue.number, '_[screenshot exceeded size limit, omitted]_');
       } catch {}
     }
     ```
   - Return `{ success: true, issueUrl: issue.html_url }`.

4. **Error handling — NO generic re-wrap.** Wrap the createIssue block in try/catch:
   ```ts
   catch (err) {
     logger.error({...ctx, err}, 'feedback submission failed');
     if (err instanceof GitHubApiError) {
       return { success: false, error: `GitHub ${err.status}: ${err.message}` };
     }
     return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
   }
   ```
  </action>
  <verify><automated>pnpm --filter web typecheck 2>&1 | grep "feedback-actions" | head -20; true</automated></verify>
  <done>Action compiles, returns `{success, error?, issueUrl?}` shape, surfaces real errors with status codes, fetches userRole from accounts_memberships, posts screenshot as separate comment.</done>
  <commit>fix(feedback): surface real errors and resolve user role from membership</commit>
</task>

<task type="auto" id="5">
  <name>Task 5: Rewrite feedback-button.tsx</name>
  <files>apps/web/app/home/_components/feedback-button.tsx</files>
  <action>
Replace file. `'use client'` at top.

1. **Props:** `{ userName: string; userEmail: string; accountSlug?: string; accountType?: string }`. **Remove** the `NEXT_PUBLIC_SENTRY_ENVIRONMENT` env gate — render unconditionally.

2. **State:** `open` (boolean), `screenshot` (string|null), `capturing` (boolean), `submitting` (boolean via useTransition).

3. **Form:** `useForm` with `zodResolver(SubmitFeedbackSchema)`, `defaultValues`:
   ```
   { title:'', type:'bug', priority:'p2', module:'' as any, severity:'' as any,
     description:'', stepsToReproduce:'', expectedVsActual:'',
     pageUrl:'', accountSlug, accountType, userName, userEmail, screenshot: undefined }
   ```
   (Empty strings for module/severity prevent zodResolver from crashing pre-render; the enum will mark them invalid and force user selection.)

4. **Trigger button** (`data-test="feedback-button"`): on click:
   - Set `pageUrl` via `form.setValue('pageUrl', window.location.href)`.
   - Attempt screenshot capture BEFORE opening dialog:
     ```ts
     setCapturing(true);
     try {
       const { default: html2canvas } = await import('html2canvas');
       const canvas = await html2canvas(document.body, { scale: 1, logging: false, useCORS: true });
       // downscale to max width 800
       const ratio = Math.min(1, 800 / canvas.width);
       const target = document.createElement('canvas');
       target.width = Math.round(canvas.width * ratio);
       target.height = Math.round(canvas.height * ratio);
       target.getContext('2d')!.drawImage(canvas, 0, 0, target.width, target.height);
       const dataUrl = target.toDataURL('image/jpeg', 0.5);
       setScreenshot(dataUrl);
       form.setValue('screenshot', dataUrl);
     } catch (e) {
       console.warn('[feedback] screenshot capture failed', e);
       setScreenshot(null);
     } finally {
       setCapturing(false);
       setOpen(true);
     }
     ```

5. **Dialog:** `max-w-2xl`, Shadcn `<Dialog>` + `<Form>`. Field order:
   - Row 1: Title (full width)
   - Row 2 (grid 3 cols): Module select | Type select | Severity select
   - Row 3 (grid 2 cols): Priority select | (empty)
   - Row 4: Description textarea
   - Row 5: Steps to Reproduce textarea (optional hint via FormDescription)
   - Row 6: Expected vs Actual textarea (optional hint)
   - Row 7: Screenshot preview — if `screenshot` set, render `<img src={screenshot} className="max-h-[200px] object-contain rounded border" />`; else show muted text "No screenshot captured".

6. **data-test attrs (preserve + add):** `feedback-title-input`, `feedback-type-select`, `feedback-priority-select`, `feedback-description-input`, `feedback-submit-button`, `feedback-module-select`, `feedback-severity-select`, `feedback-steps-input`, `feedback-expected-actual-input`.

7. **Module select** options sourced from `MODULE_LABELS` (value=enum slug, label=display name). **Severity select** options: Critical/High/Medium/Low.

8. **Submit handler:**
   ```ts
   const onSubmit = (values: SubmitFeedbackInput) => {
     startTransition(async () => {
       const result = await submitFeedbackAction(values);
       if (result.success) {
         toast.success('Feedback submitted', { description: result.issueUrl });
         setOpen(false);
         form.reset();
         setScreenshot(null);
       } else {
         toast.error('Failed to submit feedback', { description: result.error });
       }
     });
   };
   ```
   No `toast.promise` — use manual toast since action returns instead of throwing.

9. Imports: Button, Dialog*, Form*, Input, Textarea, Select*, toast from `@kit/ui/sonner`, `useForm`, `zodResolver`, schema + types, `submitFeedbackAction`, `useState`, `useTransition`, `MessageSquare` icon (or existing).
  </action>
  <verify><automated>pnpm --filter web typecheck 2>&1 | grep "feedback-button" | head -20; true</automated></verify>
  <done>Component renders without env gate; dynamic-imports html2canvas; captures+downscales before opening dialog; preserves data-test convention; surfaces real error messages in toast.</done>
  <commit>feat(feedback): rebuild feedback button v2 with screenshot capture and new fields</commit>
</task>

<task type="auto" id="6">
  <name>Task 6: Update Notion sync workflow for module + severity</name>
  <files>.github/workflows/notion-sync.yml</files>
  <action>
Edit only. After the existing `const labels = context.payload.issue.labels.map(l => l.name);` line:

1. Add module display-name lookup (mirror `MODULE_LABELS` from schema):
   ```js
   const moduleLabels = {
     'rate-cards':'Rate Cards','shipments':'Shipments','purchase-orders':'Purchase Orders',
     'invoice-validation':'Invoice Validation','charge-templates':'Charge Templates',
     'lsp-management':'LSP Management','onboarding':'Onboarding','other':'Other'
   };
   const moduleLabel = labels.find(l => l.startsWith('module:'));
   const modulePrefix = moduleLabel ? `[${moduleLabels[moduleLabel.slice(7)] || moduleLabel.slice(7)}]` : '';
   const severityLabel = labels.find(l => l.startsWith('severity:'));
   const severityPrefix = severityLabel ? `[SEV:${severityLabel.slice(9)}]` : '';
   ```
2. Where `issueTitle` is built/used, prepend: `issueTitle = `${modulePrefix}${severityPrefix} ${issueTitle}`.trim();` (or equivalent — wherever the title is finalized before the Notion POST body).
3. Do NOT add a Severity property to the Notion payload (per research recommendation — avoids 400 errors).
4. Leave all existing source/type/priority mappings intact.
  </action>
  <verify><automated>grep -q "module:" .github/workflows/notion-sync.yml && grep -q "severity:" .github/workflows/notion-sync.yml</automated></verify>
  <done>Workflow file parses both label families and prepends them to the Notion title without touching other mappings.</done>
  <commit>ci(notion-sync): prefix titles with module and severity labels</commit>
</task>

<task type="auto" id="7">
  <name>Task 7: Verify mount points unchanged</name>
  <files>apps/web/app/home/[account]/layout.tsx, apps/web/app/home/(user)/layout.tsx</files>
  <action>
Read both files. Confirm `<FeedbackButton ... />` mounts at:
- `[account]/layout.tsx` ~L146 and ~L199 with props `userName`, `userEmail`, `accountSlug={account}`, `accountType`.
- `(user)/layout.tsx` ~L61 and ~L89 with props `userName`, `userEmail`.

The new FeedbackButton signature accepts these exact props (slug/type optional). **No edits required** unless line numbers shifted or prop names mismatch — in which case make minimal edits to match the new signature.
  </action>
  <verify><automated>grep -n "FeedbackButton" apps/web/app/home/\[account\]/layout.tsx apps/web/app/home/\(user\)/layout.tsx</automated></verify>
  <done>All four mount sites compile against the new FeedbackButton props.</done>
  <commit>(no commit unless edits needed)</commit>
</task>

<task type="auto" id="8">
  <name>Task 8: Final typecheck + lint on changed files</name>
  <files>(none)</files>
  <action>
Run:
```
pnpm --filter web typecheck
pnpm --filter web lint apps/web/app/home/_components/feedback-button.tsx apps/web/app/home/_lib/schemas/feedback.schema.ts apps/web/app/home/_lib/server/feedback-actions.ts apps/web/app/home/_lib/server/github-issue.service.ts
```
Fix any errors before declaring done. If lint command form differs in this repo, fall back to `pnpm --filter web lint` on the whole package.
  </action>
  <verify><automated>pnpm --filter web typecheck</automated></verify>
  <done>Zero TS errors. Zero lint errors on the five rewritten files.</done>
  <commit>(no commit — verification only)</commit>
</task>

</tasks>

<success_criteria>
- Feedback button renders in all envs (no NEXT_PUBLIC_SENTRY_ENVIRONMENT gate).
- Clicking the button captures a screenshot before opening the dialog (best-effort, never blocks).
- Dialog shows all fields including Module, Severity, Steps, Expected vs Actual, and screenshot preview.
- Submitting creates a GitHub issue with labels: `uat-feedback`, type, `priority:*`, `severity:*`, `module:*`, `env:*`, persona.
- Screenshot is posted as a separate issue comment IFF base64 length < 60000; oversized screenshots produce a `_[screenshot exceeded size limit, omitted]_` comment.
- userRole is sourced from `accounts_memberships.account_role` for the current account (or `'Unknown'` on personal routes / no membership).
- Failed submissions show real error messages including HTTP status code in the toast — no generic "Failed to submit feedback".
- Notion sync prepends `[Module Name][SEV:level]` to issue titles.
- `pnpm --filter web typecheck` passes. Lint passes on the five changed files.
- 6 atomic commits on `feat/feedback-button-v2`.
</success_criteria>
