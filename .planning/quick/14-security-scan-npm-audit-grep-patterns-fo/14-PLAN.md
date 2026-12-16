---
phase: quick-14
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - .planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md
autonomous: true
requirements: [SEC-AUDIT]

must_haves:
  truths:
    - "npm audit results for CRITICAL and HIGH vulnerabilities are documented"
    - "Hardcoded secrets scan results are documented"
    - "Unauthenticated API routes are identified"
    - "Vendor role permission check (SEC-004) is documented"
    - "Input validation gaps (SEC-009) are identified"
    - "Dashboard auth bypass TODOs (SEC-011) are found"
    - "console.log count (SEC-010) is documented"
  artifacts:
    - path: ".planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md"
      provides: "Complete security scan report"
---

<objective>
Run a comprehensive security scan across the codebase and produce a report-only document covering npm audit, hardcoded secrets, unauthenticated routes, permission misconfigurations, input validation gaps, auth bypass TODOs, and console.log pollution.

Purpose: Identify security vulnerabilities and hygiene issues without making any code changes.
Output: security-scan-report.md committed to current branch.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@CLAUDE.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Run all security scans and collect raw findings</name>
  <files>.planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md</files>
  <action>
Run each scan below from the repo root (/Users/vjvihsy/claude-projects/trizel-ai). Collect all output. Do NOT fix anything.

1. **npm audit** — Run `pnpm audit --prod` (allow non-zero exit). Extract all CRITICAL and HIGH entries: package name, severity, fix available (yes/no).

2. **Hardcoded secrets grep** — Use the Grep tool to search `*.ts`, `*.tsx`, `*.js`, and `*.env*` files (exclude node_modules, .git, pnpm-lock.yaml) for these patterns (case-insensitive):
   - `supabase.*key` (looking for hardcoded Supabase keys, not env references)
   - `service_role`
   - `anon.*key`
   - `secret\s*[:=]` (assignment patterns, not schema comments)
   - `password\s*[:=]`
   - `api_key\s*[:=]`
   - `RESEND_API_KEY`
   - `bearer\s+[a-zA-Z0-9]` (hardcoded bearer tokens)

   For each match, determine if it is a real hardcoded secret vs an env var reference / type definition / comment. Only flag actual hardcoded values.

3. **Unauthenticated API routes** — List all `route.ts` files under `apps/web/app/api/`. For each, check if the file contains calls to `createClient`, `getUser`, `requireUser`, `getSupabaseServerClient`, `enhanceRouteHandler` with `auth: true`, or similar auth patterns. List any routes missing auth.

4. **SEC-004: Vendor role permissions** — Search for `settings.manage` in the codebase. Check if any seed data, migration, or schema file assigns `settings.manage` to a vendor role. Report PASS if vendor does not have settings.manage, FAIL if it does.

5. **SEC-009: Input validation** — For each API route handler in `apps/web/app/api/`, check if routes that read `req.body`, `request.json()`, `searchParams`, or dynamic `params` use Zod schema validation (either directly or via `enhanceRouteHandler` with `schema`). Flag routes that accept input without validation.

6. **SEC-011: Dashboard auth bypass** — Search for TODO/FIXME/HACK comments in `apps/web/app/home/` that mention role checks, auth, permission, bypass, skip, or disable.

7. **SEC-010: console.log in production** — Count `console.log` occurrences in `apps/web/app/` and `apps/web/lib/` (exclude test files, node_modules). Report total count.

After collecting all findings, write a single `security-scan-report.md` file to `.planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md` with the following structure per item:

```
## [N]. [Scan Name]

**Status:** PASS | FAIL | WARN
**Findings:** [list issues with file paths, or "No issues found"]
**Recommended fix:** [one-line recommendation, or "N/A"]
```

Include a summary table at the top with all 7 checks and their status.
  </action>
  <verify>
    <automated>test -f /Users/vjvihsy/claude-projects/trizel-ai/.planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md && grep -c "Status:" /Users/vjvihsy/claude-projects/trizel-ai/.planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md</automated>
  </verify>
  <done>security-scan-report.md exists with all 7 scan sections, each having Status/Findings/Recommended fix. File is committed to current branch.</done>
</task>

</tasks>

<verification>
- security-scan-report.md exists in the plan directory
- Report contains all 7 scan sections with PASS/FAIL/WARN status
- No code changes were made (git diff shows only the new report file)
</verification>

<success_criteria>
- All 7 security checks executed and documented
- Report committed to current branch
- Zero code modifications (report only)
</success_criteria>

<output>
After completion, create `.planning/quick/14-security-scan-npm-audit-grep-patterns-fo/14-SUMMARY.md`
</output>
