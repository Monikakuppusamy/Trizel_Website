---
phase: 38-parser-row-level-validation
plan: 02
type: execute
wave: 2
depends_on:
  - "38-01"
files_modified:
  - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
autonomous: true
requirements:
  - UPLD-03

must_haves:
  truths:
    - "rate-card-upload.ts no longer declares a private parseDate function"
    - "All 3 existing callsites (lines 835, 836, 1192, 1193 of the original file) continue to receive the same YYYY-MM-DD string (or null) as before the refactor — behavior-preserving"
    - "rate-card-upload.ts imports parseTemplateDate from ~/lib/utils/date-parse"
    - "The module-private helpers isValidDateComponents and formatDateComponents are either removed from rate-card-upload.ts (if no other caller remains) or left in place (if another caller exists) — grep must verify the choice"
    - "Rate-card upload suite continues to compile and rate-card-validation tests (if any cover date parsing) still pass"
  artifacts:
    - path: "apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts"
      provides: "Rate-card upload — now consumes the shared date parser instead of its own private one"
      contains: "parseTemplateDate"
  key_links:
    - from: "apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts"
      to: "apps/web/lib/utils/date-parse.ts"
      via: "named import { parseTemplateDate }"
      pattern: "from '~/lib/utils/date-parse'"
---

<objective>
Swap the private `parseDate` function inside `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` for the shared `parseTemplateDate` util created in Plan 01. Behavior-preserving refactor per D-01: every callsite must continue to receive the same YYYY-MM-DD string (or null) it did before. Callsites currently discard the extra `error`/`imputedYear` fields — preserve that behavior by projecting `.value` at each callsite (or via a thin local adapter at the top of the file to minimize diff).

Purpose: D-01 mandates a single shared parser after Phase 38. Rate-card upload must migrate off the private copy in this phase; otherwise two implementations diverge again.

Output: Modified `rate-card-upload.ts` — parseDate function body removed, import of parseTemplateDate added, 3+ callsites swapped. No test changes (behavior-preserving by D-01); typecheck + existing tests remain green.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/phases/38-parser-row-level-validation/38-CONTEXT.md
@.planning/phases/38-parser-row-level-validation/38-PATTERNS.md
@.planning/phases/38-parser-row-level-validation/38-01-SUMMARY.md
@apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
@apps/web/lib/utils/date-parse.ts

<interfaces>
<!-- The newly-created shared util (from Plan 01): -->

From apps/web/lib/utils/date-parse.ts:
```typescript
export function parseTemplateDate(raw: unknown): {
  value: string | null;
  error?: string;
  imputedYear?: boolean;
};
```

<!-- The existing callsites inside rate-card-upload.ts that must be updated: -->

Lines 835-836 (block parseDate → YYYY-MM-DD):
```typescript
const parsedValidFrom = parseDate(validFrom);
const parsedValidTo = parseDate(validTo);
```

Lines 1192-1193 (nullish-safe row-level):
```typescript
laneValidFrom: (row['Lane Valid From'] || row['Valid From']) ? (parseDate(row['Lane Valid From'] || row['Valid From']) ?? undefined) : undefined,
laneValidTo: (row['Lane Valid To'] || row['Valid To']) ? (parseDate(row['Lane Valid To'] || row['Valid To']) ?? undefined) : undefined,
```

<!-- Shape shift: old parseDate(string): string | null → new parseTemplateDate(unknown): { value, error?, imputedYear? } -->
<!-- The minimal diff is a top-of-file local adapter that preserves the old signature: -->
<!--   const parseDate = (s: string) => parseTemplateDate(s).value; -->
<!-- Then the existing callsites compile unchanged. -->
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Swap rate-card-upload.ts private parseDate for shared parseTemplateDate (behavior-preserving refactor)</name>
  <files>apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts</files>
  <read_first>
    - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts (read lines 1-30 for existing imports, lines 670-770 for the function bodies to remove, AND run an in-file grep for `parseDate(` to confirm the full list of callsites — the PATTERNS.md captured 4 callsites at lines 835, 836, 1192, 1193; re-verify)
    - apps/web/lib/utils/date-parse.ts (confirm the exported shape — `parseTemplateDate(raw: unknown): { value: string | null; error?: string; imputedYear?: boolean }`)
    - .planning/phases/38-parser-row-level-validation/38-CONTEXT.md (re-read D-01 "discretion" note — implementer may do one-commit or two-commit landing; both are acceptable)
    - .planning/phases/38-parser-row-level-validation/38-PATTERNS.md (re-read "MOD apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts" section — confirms the adapter-thunk strategy is endorsed)
  </read_first>
  <action>
**Step 1 — Add the import.** At the top of `rate-card-upload.ts`, alongside the existing imports (preserve alphabetical/grouping convention — look at the file head first), add:

```typescript
import { parseTemplateDate } from '~/lib/utils/date-parse';
```

The path alias `~/lib/*` resolves to `apps/web/lib/*` per `apps/web/tsconfig.json` paths config — confirmed by existing usages like `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` importing `~/lib/utils/date-format`.

**Step 2 — Choose the adapter strategy.** Use the **local-thunk adapter** to minimize diff size (D-01's endorsed approach — per PATTERNS.md). Just above the `// Helper function to parse date ...` JSDoc at line ~687, insert:

```typescript
// Thin adapter preserving the old (string) -> (string | null) signature.
// The shared parseTemplateDate returns { value, error?, imputedYear? }; rate-card
// callers only care about the parsed value (their upstream validation already
// surfaces invalid-date errors via rate-card-validation.ts). See Phase 38 D-01
// for the extraction rationale.
function parseDate(dateString: string): string | null {
  return parseTemplateDate(dateString).value;
}
```

**Step 3 — Remove the old body.** Delete lines 687-765 (the original `function parseDate(dateString: string): string | null { ... }` body, including the leading JSDoc comment at lines 687-689). The thin adapter from Step 2 replaces it.

**Step 4 — Audit the module-private helpers.** Grep for other callers of `isValidDateComponents(` and `formatDateComponents(` INSIDE `rate-card-upload.ts` (exclude the helpers' own definitions):

```bash
grep -nE "(isValidDateComponents|formatDateComponents)\(" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
```

- If NO other callers remain (expected outcome — these were parseDate's private helpers), DELETE lines 675-685 (both helper function bodies). The shared util `date-parse.ts` already contains its own copies.
- If any other caller exists (unexpected), LEAVE both helpers in place and add a JSDoc comment above them noting that a copy also lives in `apps/web/lib/utils/date-parse.ts`.

**Step 5 — Do NOT change any of the following:**
- Callsites at lines 835, 836, 1192, 1193. They continue to call the local `parseDate(...)` adapter; their string-typed arguments are re-widened to `unknown` at the shared-util boundary with no behavior change.
- The rate-card validation layer in `rate-card-validation.ts` (different file, handles user-facing error messaging).
- Any test fixtures or test files in `apps/web/app/home/[account]/rate-cards/_lib/`.

**Step 6 — Verify no case-sensitivity regression.** The shared `parseTemplateDate` is case-insensitive on month abbreviations (D-02 behavior change relative to the old rate-card parseDate). Rate-card inputs in the existing test fixtures use canonical case (`Mar`, `Aug`, etc.) so this is a strict superset — no rate-card callsite will break. But DO re-run `pnpm test` within `apps/web` to confirm no test depended on case-sensitivity rejecting mixed-case months (if any such test exists, the test would need to be re-labeled as "now accepts" — flag this in the summary rather than silently changing test expectations).

**Do NOT:**
- Inline the `.value` access at every callsite. The adapter keeps the diff minimal and keeps the callsite semantics identical.
- Remove the `~/lib/utils/date-parse` import if Plan 01's file is already shipped. It's the new source of truth.
- Change any of the surrounding logging, return types, or rate-card schema.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck && pnpm --filter web test --run rate-card</automated>
  </verify>
  <acceptance_criteria>
    - The shared parser is imported: `grep "from '~/lib/utils/date-parse'" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` returns exactly one match, and `grep "parseTemplateDate" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` returns at least one match.
    - The old parseDate body is gone: `grep -c "includes('.')" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` returns 0 (the old parseDate was the only caller of `.includes('.')` on dates).
    - The local adapter exists: `grep -E "^function parseDate\(dateString: string\): string \| null" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` returns exactly one match, AND `grep "parseTemplateDate(dateString).value" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` returns a match.
    - All callsites still compile: `grep -c "parseDate(" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` returns at least 4 (1 adapter body + 3+ callsites).
    - Helpers either removed or preserved-with-note: run `grep -cE "^function (isValidDateComponents|formatDateComponents)" apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` — if other callers in the same file required keeping them, returns 2; if removed (expected), returns 0.
    - `pnpm --filter web typecheck` exits 0.
    - `pnpm --filter web test --run rate-card` exits 0 (existing rate-card tests still pass — refactor is behavior-preserving).
  </acceptance_criteria>
  <done>Rate-card upload consumes the shared `parseTemplateDate` util. The private parseDate body is gone (replaced by a thin adapter). Rate-card tests still pass. Codebase now has a single source of truth for date parsing (`apps/web/lib/utils/date-parse.ts`).</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

No new trust boundaries. This plan is a behavior-preserving refactor of pure parsing code; the trust boundaries (spreadsheet cell → parser) are identical to the ones the original private `parseDate` already crossed.

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-38-05 | Tampering | Refactored rate-card callsites | accept | The shared util is a strict superset of the old parseDate's accept-set (D-01 mandate). No fewer formats are accepted; the only behavior delta is case-insensitive month abbreviations, which widens acceptance, not narrows it. Existing rate-card test fixtures use canonical-case months and continue to parse. |
| T-38-06 | Information Disclosure | Import path exposure | accept | Path `~/lib/utils/date-parse` is a build-time alias; no sensitive info encoded. |
</threat_model>

<verification>
- `pnpm --filter web typecheck` passes.
- `pnpm --filter web test --run rate-card` passes.
- All `<acceptance_criteria>` greps return the expected values.
- Rate-card upload flow manually verified via a local end-to-end pass (optional; not in scope for automated verification).
</verification>

<success_criteria>
- rate-card-upload.ts imports `parseTemplateDate` from the shared util.
- Old parseDate body is deleted; thin adapter preserves the original (string)→(string|null) contract at existing callsites.
- No rate-card regression: existing tests still pass, typecheck still clean.
- Codebase has a single date parser implementation (the shared util); rate-card private copy is gone.
</success_criteria>

<output>
After completion, create `.planning/phases/38-parser-row-level-validation/38-02-SUMMARY.md` summarizing the refactor: files touched, grep-verification of callsite updates, whether the helpers were removed or retained, and the rate-card test result.
</output>
