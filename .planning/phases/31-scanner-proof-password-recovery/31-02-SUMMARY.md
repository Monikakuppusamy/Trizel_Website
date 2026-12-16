---
phase: 31-scanner-proof-password-recovery
plan: "02"
subsystem: auth/email-templates
tags:
  - auth
  - supabase
  - email-template
dependency_graph:
  requires: []
  provides:
    - "reset-password.html updated to point at /auth/reset-password-accept route"
  affects:
    - "Local Inbucket recovery email smoke testing"
    - "AUTH-01 local dev flow alignment"
tech_stack:
  added: []
  patterns:
    - "Supabase Go html/template placeholder substitution"
key_files:
  created: []
  modified:
    - apps/web/supabase/templates/reset-password.html
decisions:
  - "Dropped &next=/update-password from template HREF — route hard-codes pathsConfig.auth.passwordUpdate per D-06, making the param dead weight"
  - "Added &email={{ .Email }} — required argument for admin.generateLink({ type: 'recovery', email }) per @supabase/auth-js@2.93.1 types.d.ts:735-740"
  - "Path changed from /auth/verify-email to /auth/reset-password-accept to align local template with new scanner-proof recovery route (Plan 01)"
  - "No other templates touched — AUTH-04 regression guard (invite-user.html, magic-link.html, confirm-email.html, change-email-address.html unchanged)"
metrics:
  duration: "5 minutes"
  completed: "2026-04-17T01:20:05Z"
  tasks_completed: 1
  tasks_total: 1
  files_modified: 1
requirements_addressed:
  - AUTH-01
  - AUTH-03
---

# Phase 31 Plan 02: Update reset-password.html CTA HREF Summary

## One-liner

Single-line surgical edit in reset-password.html: CTA HREF changed from `/auth/verify-email` (old scanner-pre-consumed flow) to `/auth/reset-password-accept` with `email={{ .Email }}` added and `next=/update-password` dropped.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Replace CTA HREF on line 46 of reset-password.html | fd500d43 | apps/web/supabase/templates/reset-password.html |

## Changes Made

### Task 1: Replace CTA HREF on line 46

**File:** `apps/web/supabase/templates/reset-password.html`

**Diff (1 line changed):**
```diff
-                          <a href="{{ .SiteURL }}/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password"
+                          <a href="{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}"
```

**Three atomic changes in single edit:**
1. Path: `/auth/verify-email` → `/auth/reset-password-accept`
2. Dropped: `&next=/update-password` (dead weight — route hard-codes per D-06)
3. Added: `&email={{ .Email }}` (required by admin.generateLink recovery type)

## Verification Evidence

### Check 1: New HREF present
```
grep -F "{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}" apps/web/supabase/templates/reset-password.html
→ PASS (line 46 matched)
```

### Check 2: Old HREF absent
```
grep -F "/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password" apps/web/supabase/templates/reset-password.html
→ PASS (no match, exit 1)
```

### Check 3: Exactly one reset-password-accept occurrence
```
grep -c "reset-password-accept" → 1
→ PASS
```

### Checks 4a/4b: No typo variants (underscore/mixed-separator)
```
→ PASS (both absent)
```

### Check 5: email={{ .Email }} present exactly once
```
grep -c "email={{ .Email }}" → 1
→ PASS
```

### Checks 6-8: Security notice, anchor text, footer preserved
```
→ PASS (all byte-identical)
```

### Check 9: Line count unchanged
```
wc -l → 92 (original 92 — no lines added or removed)
→ PASS
```

### Check 10: AUTH-04 regression guard
```
git diff --name-only apps/web/supabase/templates/
→ apps/web/supabase/templates/reset-password.html (only)
→ PASS
```

## Deviations from Plan

None — plan executed exactly as written. Single-line edit on line 46. All 10 automated acceptance criteria passed.

Note: `pnpm --filter web typecheck` reports pre-existing errors in unrelated files (charge-templates, rate-cards, invoices). These are out-of-scope per the scope boundary rule — the email template is static HTML not compiled by TypeScript. No new errors introduced by this plan.

## Decisions Made

1. **Drop `next=/update-password`**: Route (Plan 01) hard-codes `pathsConfig.auth.passwordUpdate` per D-06. Carrying `next` in the template would be dead weight that the route ignores.

2. **Add `email={{ .Email }}`**: The `admin.generateLink({ type: 'recovery', email })` call in Plan 01's route requires the email argument. Without `email=` in the URL, the route's pre-flight validation fails and redirects to `/auth/verify-email` with no token — user-visible symptom "Invalid verification link". The `{{ .Email }}` placeholder is proven live in this project: `change-email-address.html:47` uses it today.

3. **AUTH-04 regression guard honored**: The four other templates (`invite-user.html`, `magic-link.html`, `confirm-email.html`, `change-email-address.html`) that currently point at `/auth/verify-email` for non-recovery flows were not touched.

## Self-Check

### Files exist
- [x] `apps/web/supabase/templates/reset-password.html` — modified, confirmed

### Commits exist
- [x] `fd500d43` — confirmed via `git log`

## Self-Check: PASSED
