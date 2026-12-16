---
status: partial
phase: 21-github-api-route
source: [21-VERIFICATION.md]
started: 2026-03-26T20:35:00Z
updated: 2026-03-26T20:35:00Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. End-to-End Issue Creation
expected: Set env vars, submit feedback via UI. Toast shows success. GitHub Issue appears in Malvin-SCM/trizel-ai with labels `uat-feedback`, `nagi`, `env:development`, `bug`, `priority:high` and body sections Description, Environment, Reporter, footer.
result: [pending]

### 2. Missing Env Var Error Handling
expected: Remove GITHUB_TOKEN, submit feedback. Error toast shows. Server logs structured error with missing config context.
result: [pending]

### 3. QA Environment Label Mapping
expected: Set NEXT_PUBLIC_SENTRY_ENVIRONMENT=qa, submit feedback. Issue has labels `uat-feedback`, `lovisa`, `env:qa`.
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
