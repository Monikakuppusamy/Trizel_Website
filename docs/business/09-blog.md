# Blog

**Owner:** Marketing / Platform
**Last reviewed:** 2026-08-11

The public blog at `/blog` plus the in-app portal where designated users write and
publish posts.

---

## 1. What changed and why

The blog used to be file-backed: posts were `.mdoc` files in `apps/web/content/posts/`,
read by Keystatic. Publishing meant committing to the app repo and waiting for a Vercel
redeploy, and only super admins could reach the Keystatic UI — which was itself disabled
(its GitHub OAuth secrets are intentionally unset).

Posts now live in `public.blog_posts`. Publishing takes effect immediately via
`revalidatePath`, with no deploy.

**Keystatic still owns `documentation` and `changelog`.** Only the `posts` collection moved.
Because `CMS_CLIENT` is a single global env var, the blog routes select their client
explicitly with `createCmsClient('supabase')`; everything else uses the default.

---

## 2. Who can do what

Access is **not account-scoped** — the blog is one global marketing surface, not tenant
data. Permission comes from `public.blog_members`, which is separate from account roles
and `app_permissions`.

| Role | Read drafts | Create / edit | Publish | Delete |
|---|---|---|---|---|
| Anonymous visitor | no | no | no | no |
| Signed-in non-member | no | no | no | no |
| `blog_members.role = 'author'` | yes | own posts, while draft or review | **no** | own drafts only |
| `blog_members.role = 'editor'` | yes | anything | yes | anything |
| Super admin | yes | anything | yes | anything |

Super admins are implicitly editors (`public.is_blog_editor()` checks
`public.is_super_admin()` first). That is also the bootstrap path: the first
`blog_members` row has to be inserted by a super admin or via SQL.

### Adding a blog manager

```sql
insert into public.blog_members (user_id, role)
values ('<auth.users.id>', 'editor')
on conflict (user_id) do update set role = excluded.role;
```

The **Blog** sidebar entry only appears for blog members, and `/home/blog` returns 404 for
everyone else — a non-member has no reason to learn the route exists.

### Why authors cannot self-publish

Enforced by the `blog_posts_protect_publishing` trigger, not only by the UPDATE policy. A
policy alone is insufficient: an author editing their own draft satisfies the
USING/WITH CHECK clauses and could flip `status` to `published` inside an otherwise-legal
update.

The trigger is deliberately **SECURITY INVOKER**. As SECURITY DEFINER it would see
`current_user` as the function owner (`postgres`) rather than the calling role, so the
`authenticated` guard would never match and any author could publish.

---

## 3. Public read path

`/blog` and `/blog/[slug]` read through `@kit/cms-supabase`, which implements the same
`CmsClient` interface as the Keystatic and WordPress adapters — so the page components did
not change.

**That adapter uses the service-role client, and this is deliberate.**
`supabase/schemas/00-privileges.sql` revokes `USAGE` on schema `public` from `anon`
project-wide, so a logged-out visitor cannot read *any* table; the request fails with
"permission denied for schema public" before RLS is consulted. Reading the blog as `anon`
would require relaxing that baseline, which protects every other table in the database.

Because it bypasses RLS, the adapter is constrained by construction:

- **read-only** — `CmsClient` exposes no mutations, and none were added.
- **every query hard-codes `status = 'published'`**, not derived from any argument, so no
  caller can widen it to reach drafts.

> Do not add a parameter that relaxes the status filter. Anything needing drafts must use
> the RLS-bound client, which is what the portal does.

The anon SELECT policy and grant on `blog_posts` are kept as defense-in-depth: they
document intent and make the table correct if the anon baseline is ever relaxed.

---

## 4. Content format

Post bodies are **Markdown**, stored as text and rendered server-side through Markdoc,
reusing the existing `.markdoc` article styling. Markdoc does not evaluate raw HTML and no
custom tags are registered, so a post body cannot inject markup or scripts.

---

## 5. Images

Uploads go to the public `blog_media` bucket at **`<user_id>/<uuid>.<ext>`**. That leading
folder is load-bearing: `blog_media_insert` checks
`(storage.foldername(name))[1] = auth.uid()`, so an author cannot write outside their own
prefix, and delete/update are scoped the same way (editors may touch anything).

Limits mirror the bucket definition — 10 MB, and JPEG/PNG/WebP/GIF/AVIF only. The client
re-checks both in `_lib/blog-media.ts` purely for a better error message; storage rejects
mismatches regardless.

Two entry points in the editor:

- **Cover image** — uploads and fills `image_url`. The field also accepts a pasted value,
  because posts imported from Keystatic reference site-relative paths like
  `/images/posts/indie-hacker.webp` that were never in the bucket. The `imageUrl` schema
  therefore accepts an absolute URL *or* a `/path`, not a strict URL.
- **Insert image** (Content card) — uploads and drops `![](url)` at the caret.

The Supabase hostname is already registered in `next.config.mjs` `images.remotePatterns`,
so `next/image` renders these URLs without further configuration.

> **Known gap:** removing or replacing a cover image only clears the field — the object
> stays in the bucket. There is no orphan cleanup yet.

---

## 6. Migrating the old file-backed posts

`apps/web/scripts/import-keystatic-posts.mjs` imports `content/posts/*.mdoc` into
`blog_posts`.

```bash
cd apps/web
NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/import-keystatic-posts.mjs
```

Safe to re-run: **slugs that already exist are skipped, not overwritten.** Once a post has
been imported the portal owns it and the `.mdoc` file is a stale copy — re-running the
import must not silently revert an author's edits. `--force` overwrites anyway; that is a
rollback tool, not part of the normal import.

Use `--dry-run` to preview. It deliberately never touches the database (so it works before
credentials are available), which also means it cannot tell you which slugs already exist.

Three of the four legacy posts are Makerkit samples carrying "This is mock/placeholder
content for demonstration purposes"; the script imports those as **drafts** regardless of
their frontmatter, so only genuine content goes live.

The `.mdoc` files are left in place — they are the rollback path.

---

## 7. Gotchas

- **`CMS_CLIENT` has no default in the registry** — historically it was set only in
  `.env.local` (gitignored), so deployed environments resolved `undefined` and the registry
  threw. The blog list page swallowed that into "No posts found" and the post page returned
  a 500. It is now set in `.env.production` / `.env.qa` / `.env.development`, and
  `create-cms-client.ts` falls back to `'keystatic'`.
- **The blog list page still catches read errors**, but no longer renders them as an empty
  list — a failed read sets `failed` and the page shows an explicit error alert
  (`app/(marketing)/blog/page.tsx`). Rendering "No posts found" is what disguised the
  outage above. The read is still swallowed rather than thrown so `generateMetadata` and
  the page header keep working.
- **Changing the slug of a published post breaks its live URL.** The form warns but does
  not prevent it; there is no redirect handling yet.
- The `blog_media` storage bucket departs from the `account_id`-in-the-path convention
  because blog media is not tenant data. Writes are gated on blog membership and objects
  are pathed by author id.

---

## Key files & references

| Concern | Path |
|---|---|
| Migration | `apps/web/supabase/migrations/20260810120000_create_blog_portal.sql` |
| Rollback | `docs/migrations-rollback/20260810120000_create_blog_portal.down.sql` |
| CMS adapter | `packages/cms/supabase/` |
| Public pages | `apps/web/app/(marketing)/blog/` |
| Portal | `apps/web/app/home/(user)/blog/` |
| Import script | `apps/web/scripts/import-keystatic-posts.mjs` |
