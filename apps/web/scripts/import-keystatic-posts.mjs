/**
 * One-off import of the file-backed Keystatic blog posts into public.blog_posts.
 *
 * Run once per environment after 20260810120000_create_blog_portal.sql is
 * applied. Safe to re-run: posts whose slug already exists are SKIPPED, not
 * overwritten. Once a post has been imported it is owned by the portal, and the
 * .mdoc file is a stale copy -- re-running must not silently revert edits made
 * by an author.
 *
 * Pass --force to overwrite existing rows from the files anyway. That is a
 * rollback tool, not part of the normal import.
 *
 * The three Makerkit sample posts are imported as drafts regardless of their
 * frontmatter status -- they carry "This is mock/placeholder content for
 * demonstration purposes" and should not go live on a customer-facing site.
 * Only genuine content is published.
 *
 * Usage:
 *   cd apps/web
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SECRET_KEY=... \
 *     node scripts/import-keystatic-posts.mjs
 *
 * Add --dry-run to print what would be written without touching the database.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// resolved from this file, not the cwd, so the script works from anywhere
const WEB_APP_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const CONTENT_DIR = path.join(WEB_APP_ROOT, 'content', 'posts');
const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');

const PLACEHOLDER_MARKER = /placeholder content|mock\/placeholder/i;

/**
 * Minimal YAML frontmatter reader. The post frontmatter only uses flat scalars
 * and empty inline arrays, so a full YAML parser would be overkill here.
 */
function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  if (!match) {
    return { data: {}, body: raw };
  }

  const [, frontmatter, body] = match;
  const data = {};

  for (const line of frontmatter.split(/\r?\n/)) {
    const fieldMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);

    if (!fieldMatch) {
      continue;
    }

    const [, key, rawValue] = fieldMatch;
    const value = rawValue.trim();

    if (value === '[]' || value === '') {
      data[key] = value === '[]' ? [] : '';
      continue;
    }

    data[key] = value.replace(/^["']|["']$/g, '');
  }

  return { data, body: body ?? '' };
}

function requireEnv(name, ...fallbacks) {
  for (const candidate of [name, ...fallbacks]) {
    if (process.env[candidate]) {
      return process.env[candidate];
    }
  }

  throw new Error(`Missing required environment variable: ${name}`);
}

async function main() {
  const files = (await readdir(CONTENT_DIR)).filter((file) =>
    file.endsWith('.mdoc'),
  );

  const posts = [];

  for (const file of files) {
    const raw = await readFile(path.join(CONTENT_DIR, file), 'utf8');
    const { data, body } = parseFrontmatter(raw);

    const slug = file.replace(/\.mdoc$/, '');
    const isPlaceholder = PLACEHOLDER_MARKER.test(body);

    posts.push({
      slug,
      title: data.title || slug,
      description: data.description || null,
      image_url: data.image || null,
      content: body.trim(),
      status: isPlaceholder
        ? 'draft'
        : data.status === 'published'
          ? 'published'
          : 'draft',
      published_at: data.publishedAt
        ? new Date(data.publishedAt).toISOString()
        : null,
      language: data.language || 'en',
      categories: Array.isArray(data.categories) ? data.categories : [],
      tags: Array.isArray(data.tags) ? data.tags : [],
    });
  }

  for (const post of posts) {
    console.log(
      `${post.status.padEnd(9)} ${post.slug} (${post.content.length} chars)`,
    );
  }

  if (DRY_RUN) {
    // deliberately does not reach the database, so --dry-run works before the
    // credentials (or @supabase/supabase-js) are available. That means it
    // cannot report which of these already exist.
    console.log(
      `\n--dry-run: nothing written. Slugs already in blog_posts would be ${
        FORCE ? 'OVERWRITTEN (--force)' : 'skipped'
      }.`,
    );
    return;
  }

  // imported lazily so --dry-run works without the dependency being resolvable
  const { createClient } = await import('@supabase/supabase-js');

  const client = createClient(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'),
    { auth: { persistSession: false } },
  );

  // an already-imported post belongs to the portal now, so the file is a stale
  // copy - importing over it would revert whatever an author has since written
  const { data: existing, error: existingError } = await client
    .from('blog_posts')
    .select('slug')
    .in(
      'slug',
      posts.map((post) => post.slug),
    );

  if (existingError) {
    console.error('Could not read existing posts:', existingError.message);
    process.exitCode = 1;
    return;
  }

  const existingSlugs = new Set(existing.map((row) => row.slug));
  const skipped = FORCE
    ? []
    : posts.filter((post) => existingSlugs.has(post.slug));
  const writable = FORCE
    ? posts
    : posts.filter((post) => !existingSlugs.has(post.slug));

  for (const post of skipped) {
    console.log(`skipped   ${post.slug} (already in blog_posts)`);
  }

  if (!writable.length) {
    console.log('\nNothing to import. Re-run with --force to overwrite.');
    return;
  }

  const { error } = await client
    .from('blog_posts')
    .upsert(writable, { onConflict: 'slug' });

  if (error) {
    console.error('Import failed:', error.message);
    process.exitCode = 1;
    return;
  }

  console.log(
    `\nImported ${writable.length} posts${
      skipped.length ? `, skipped ${skipped.length} already present` : ''
    }.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
