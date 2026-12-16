# Release Automation

How Trizel versions and documents each production release. Every push to `main` tags the commit with
its release notes embedded, and publishes a matching GitHub Release. There is no manual tagging step,
and **nothing is ever committed to a branch**.

**Last reviewed:** 2026-08-04

> This replaced hand-tagging, which had drifted: the last manual tag (`v1.12`) was cut on 2026-05-05
> while production kept shipping. See [Infrastructure & DevOps](./01-devops.md) for the surrounding
> branch → deploy flow.

---

## 1. Moving parts

| Piece | Location |
|-------|----------|
| Workflow | [`.github/workflows/release.yml`](../../.github/workflows/release.yml) |
| Notes generator | [`.github/scripts/release-notes.sh`](../../.github/scripts/release-notes.sh) |

On every push to `main` the workflow:

1. Computes the next CalVer version.
2. Generates notes for `<previous tag>..<this commit>`.
3. Creates an **annotated tag carrying those notes** and pushes it.
4. Publishes a GitHub Release with the same notes.

---

## 2. Where the release history lives

There is deliberately no `CHANGELOG.md`. The notes live in two places, neither of which is a branch:

| Place | How to read it |
|-------|----------------|
| The annotated tag | `git show v2026.08.1` — works offline, no GitHub needed |
| The GitHub Release | The repository's Releases page |

```bash
git tag -n99 -l 'v2026.*'       # every release with its full notes
git show v2026.08.1             # one release in full
git tag -l --sort=-creatordate  # newest release first
```

Because the notes are baked into the tag object, the history travels with the repository and cannot
drift out of sync with the code. A fresh clone has the entire release history without network access.

---

## 3. Versioning (CalVer)

`v<YYYY>.<MM>.<sequence within that month>`:

```
v2026.08.1   first August 2026 release
v2026.08.2   second August 2026 release
v2026.09.1   sequence resets with the month
```

The sequence is derived from existing tags, so it stays correct if a release is re-run or a month is
skipped. The historic `v1.0`…`v1.12` tags are left in place untouched.

> `package.json` `version` (`2.23.12`) is the **upstream Makerkit** version, not the product version.
> The release automation never reads or writes it.

---

## 4. What lands in a release — and what does not

This is the part worth understanding, given the `feature → develop → qa → main` promotion flow
(see [DevOps §2](./01-devops.md#2-branch--promotion-flow)).

Notes are computed from the commit range **`<previous tag>..<the commit on main>`, measured on
`main`**. So a release answers exactly one question: *what is in production now that was not in the
last release.*

Worked example — features A and B both merge into `develop`:

| Situation | Result |
|-----------|--------|
| Both promoted together (`develop → qa → main`) | Both appear in the same release. Correct — both are live. |
| B merges to `develop` *after* the `develop → qa` PR went through | B is **not** in `main`'s range, so it is not in this release. It appears in the next one, when it actually ships. |

Neither case needs manual tracking. A release cannot claim something shipped while it is still
sitting on `develop`.

The one thing that would break the guarantee is cherry-picking a commit straight into `qa` or `main`
— and [`branch-guard.yml`](../../.github/workflows/branch-guard.yml) already rejects that.

---

## 5. How notes are categorised

No PR labelling discipline is required. Each PR merge commit in the range yields a PR number, a
source branch and the PR title. The category comes from:

1. the **conventional-commit type in the PR title** when there is one — so `perf(rate-cards): …`
   raised from an `enhance/` branch is filed under Performance; otherwise
2. the **source branch prefix**, which this repo already uses consistently (`fix/`, `feature/`,
   `perf/`, `chore/`, `docs/`…).

Sections render in a fixed order — Features, Fixes, Performance, Improvements, Database,
Documentation, Maintenance, Other Changes — and empty sections are omitted.

Where a title carries a scope, the redundant type is dropped and the scope kept:

```
fix(rate-cards): show LSP company name   ->   - **rate-cards:** show LSP company name (#435)
```

Promotion PRs (`develop → qa`, `qa → main`) are skipped: they are plumbing, and the work they carry
is already listed individually.

Titles are read from the GitHub API so long titles arrive complete; the merge commit body is the
fallback, and GitHub truncates titles there with `…`.

### Getting better notes

The generator is only as good as the PR titles. A PR titled `Fix/rate comparison data loss` produces
a line that says nothing. Titled `fix(rate-cards): stop comparison dropping charges past 1000 rows`,
it produces a note you could hand to a customer. Nothing breaks either way — it just reads worse.

---

## 6. Running it manually

The workflow accepts `workflow_dispatch` with a **dry run** input, which prints the notes to the run
log and step summary without creating a tag or a Release. Use it to preview the next release.

Because `develop` is the default branch, the workflow appears in the Actions tab as soon as it merges
there — so a dry run can be exercised well before anything reaches `main`.

---

## 7. Interaction with deploys

`deploy.yml` also triggers on push to `main`, so the release and the production deploy run in
parallel. They are independent — the tag records the commit, Vercel deploys the same commit.

---

## 8. Permissions: no branch write access needed

Nothing in this automation writes to a branch:

| Action | Needs branch write? | Why |
|--------|--------------------|-----|
| Create + push the annotated tag | No | Branch protection guards *branches*. A tag is a separate ref, created with the `GITHUB_TOKEN`'s `contents: write` scope. |
| Publish the GitHub Release | No | Goes through the Releases API, not a branch push. |

`contents: write` is the only scope the workflow requests, and it uses the built-in `GITHUB_TOKEN` —
no new secret, and no admin bypass to arrange. Protection rules on `main` and `develop` are both
irrelevant to it.

Two repository settings still matter:

- **Settings → Actions → General → Workflow permissions** — confirm no org policy forces the token to
  read-only. Without `contents: write`, both the tag and the Release fail.
- **Settings → Rules** — a tag protection rule or ruleset covering `v*` would block the tag push.
  This is the only setting that can break the core function.

---

## 9. Gotchas

- **`--cleanup=verbatim` is mandatory on `git tag`.** Git's default cleanup treats lines beginning
  with `#` as comments and would silently delete every `### Features` / `### Fixes` heading from the
  tag message. The workflow sets it explicitly; do not remove it.
- **`main` and `develop` have diverged historically.** `v1.11` and `v1.12` are not reachable from
  `develop`; they were tagged on `main` and never back-merged. This does not affect the automation
  (which reads `main`), but it indicates the `main → qa → develop` back-merge is sometimes skipped.

### One-time setup

Done on 2026-08-04: `v2026.08.0` was tagged on `main` at `68650844` as a baseline, so the first
automated release covers only what ships after that point rather than everything back to `v1.12`.

For reference, the command was — note it pushes a tag ref, so it needs no branch access:

```bash
git checkout main && git pull && git tag -a v2026.08.0 -m "Baseline before automated releases" && git push origin v2026.08.0
```

---

## Key files & references

- [`.github/workflows/release.yml`](../../.github/workflows/release.yml) — the workflow
- [`.github/scripts/release-notes.sh`](../../.github/scripts/release-notes.sh) — the notes generator
- Release history: `git tag -n99`, or the GitHub Releases page
- [Infrastructure & DevOps](./01-devops.md) — environments, promotion flow, CI/CD, crons
