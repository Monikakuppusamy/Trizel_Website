---
status: partial
phase: 20-feedback-ui
source: [20-VERIFICATION.md]
started: 2026-03-26T14:30:00Z
updated: 2026-03-26T14:30:00Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Floating button is visible in dev/qa and hidden in production
expected: Button appears when NEXT_PUBLIC_SENTRY_ENVIRONMENT=development or qa; no DOM element when unset or production
result: [pending]

### 2. Modal opens and all four form fields are present and functional
expected: Dialog opens on click; Title (Input), Type (Select), Priority (Select), Description (Textarea) are all rendered and accept input
result: [pending]

### 3. Success and error toasts appear after submission
expected: toast.promise shows loading while submitting, success toast on server action returning { success: true }, error toast on failure
result: [pending]

### 4. Auto-captured context (URL, user name, email, account slug) is included in submission payload
expected: Server action receives pageUrl matching current page, userName and userEmail from session, accountSlug and accountType when on team pages
result: [pending]

## Summary

total: 4
passed: 0
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps
