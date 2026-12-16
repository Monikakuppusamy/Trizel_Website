# AT-CRIT-013 · strict TypeScript baseline and the build-workaround question

**22 Aug 2026 · measured on a local copy of the export · `pnpm install` + `tsc --noEmit`**

## Headline

**`apps/web` type-checks CLEAN under its own strict settings. Zero errors across 1,721 files.**

| Measurement | Value |
|---|---|
| Files checked, excluding `node_modules` | **1,721** |
| `error TS` count | **0** |
| tsc exit code | **0** |
| Resolved settings | `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `noUncheckedIndexedAccess: true`, `skipLibCheck: true` |

## This corrects an earlier claim

`TRIZEL_CURRENT_STATE.md` §R stated that "the codebase does not compile clean under its own strict
TypeScript settings." That was **inferred from the existence of `build-workaround.sh`, not measured,
and it is wrong for the type-check dimension.** The inference has been withdrawn.

## The run is trustworthy, and here is why

Three traps were hit and cleared before the number was believed:

1. **`timeout` does not exist on macOS.** Two runs exited 127 reporting "0 errors" while tsc had
   never started.
2. **Heap exhaustion.** The first real run died at ~2 GB with
   `FATAL ERROR: Ineffective mark-compacts near heap limit`, exit 134, still reporting "0 errors".
   The machine has 8 GB. `NODE_OPTIONS=--max-old-space-size=6144` is **required**.
3. **Empty output can mean "did not run".** So a deliberate type error was planted:

   ```ts
   export const probe: number = "this is a string, not a number";
   ```
   tsc returned exit 2 with `error TS2322: Type 'string' is not assignable to type 'number'`.
   The probe was then removed. **The run provably detects errors**, so the zero is a real zero.

## What `build-workaround.sh` actually masks

It is **not** type errors. The script rewrites the build to `next build || true` and writes a relaxed
tsconfig (`strict:false`, `noUncheckedIndexedAccess:false`). Since tsc alone passes, whatever it is
hiding lives in the rest of `next build`: ESLint, page-data collection, or static generation.

**The specific failure is still UNKNOWN.** Running `next build` needs more memory headroom than this
machine had free (0.3 GB at the time of measurement) and would likely OOM.

## Scope limits, stated plainly

- Only **`apps/web`** was measured. The 34 workspace packages were not type-checked separately,
  and `apps/e2e` and `apps/dev-tool` were not measured.
- `skipLibCheck: true` is on, as it is in the repo's own configuration, so `.d.ts` files inside
  dependencies were not verified. This is the project's setting, not a relaxation introduced here.
- `exactOptionalPropertyTypes` is unset in the resolved config, so that class of error is not covered.

## Retirement plan for `build-workaround.sh`

1. Reproduce the real `next build` failure on a machine with more than 8 GB, capturing the first error.
   The Engine is the right host, not this Mac.
2. Fix that error. It is not a type error, so the relaxed tsconfig is treating a symptom.
3. Delete the script and restore `"build": "next build"` so CI can fail honestly.
4. Add the strict `tsc --noEmit` above to CI as a gate. **It passes today**, so it can be adopted as a
   ratchet immediately, with no remediation backlog, and it will catch regressions from day one.

Step 4 is available now and is the cheapest guardrail in the programme: a green gate that costs
nothing to adopt and protects a clean baseline.

## Reproduce

```bash
cd apps/web
NODE_OPTIONS="--max-old-space-size=6144" ./node_modules/.bin/tsc --noEmit -p tsconfig.json
```
