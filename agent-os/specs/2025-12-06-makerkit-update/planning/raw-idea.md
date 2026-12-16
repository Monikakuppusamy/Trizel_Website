# Raw Idea: Makerkit Codebase Update (2.11.0 to 2.21.9)

The Trizel AI application is built on Makerkit (next-supabase-saas-kit-turbo) and needs to be updated from version 2.11.0 to the latest version 2.21.9. This involves:

## 1. Current State

- Current version: 2.11.0
- Target version: 2.21.9
- Upstream remote: git@github.com:makerkit/next-supabase-saas-kit-turbo
- There are uncommitted local changes that need to be committed first (cookie consent, Clarity analytics, Next.js security fix)

## 2. Update Process (from Makerkit docs)

- Stash or commit local changes
- Create update branch: git checkout -b update-codebase-<date>
- Fetch and merge upstream: git pull upstream main
- Resolve merge conflicts (especially pnpm-lock.yaml, database.types.ts)
- Run pnpm install
- Run typecheck and lint
- Test the application
- Create PR to merge changes

## 3. Key Considerations

- Many commits between versions with dependency updates, captcha improvements, Next.js 16 preparation
- Database schema changes may require migration handling
- Custom Trizel features must be preserved during merge
- Security: Next.js was just updated to 15.3.6 for CVE-2025-55182

## 4. Risk Areas

- Merge conflicts in heavily modified files
- Breaking changes in Makerkit APIs
- Database migration conflicts
- UI component changes
