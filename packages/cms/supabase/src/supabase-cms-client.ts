import 'server-only';

import { Cms, CmsClient } from '@kit/cms-types';
import { Tables } from '@kit/supabase/database';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

type BlogPostRow = Tables<'blog_posts'>;

/**
 * The only collection this client serves. Keystatic still owns `documentation`
 * and `changelog`, so any other collection resolves to nothing rather than
 * silently returning blog posts under the wrong name.
 */
const POSTS_COLLECTION = 'posts';

/**
 * @name SupabaseCmsClient
 * @description Reads published blog posts from public.blog_posts for the public
 * marketing pages.
 *
 * IMPORTANT -- why this uses the service-role client:
 *
 * supabase/schemas/00-privileges.sql revokes USAGE on schema public from the
 * `anon` role project-wide, so a logged-out visitor cannot read any table; the
 * request fails before RLS is consulted. Reading the public blog as `anon` is
 * therefore impossible without relaxing that baseline, which protects every
 * other table in the database.
 *
 * The trade-off is that this client bypasses RLS, so it is deliberately
 * constrained:
 *
 *   - read-only. CmsClient exposes no mutation methods, and none are added
 *     here. All authoring goes through the RLS-bound client in the portal.
 *   - every query hard-codes status = 'published'. That filter is NOT derived
 *     from any argument, so no caller can widen it to reach drafts.
 *
 * Do not add a parameter that relaxes the status filter. If a caller needs
 * drafts, it needs the RLS-bound client, not this one.
 */
class SupabaseCmsClient implements CmsClient {
  async getContentItems(options?: Cms.GetContentItemsOptions) {
    if (options?.collection && options.collection !== POSTS_COLLECTION) {
      return { total: 0, items: [] };
    }

    const client = getSupabaseServerAdminClient();

    let query = client
      .from('blog_posts')
      .select('*', { count: 'exact' })
      // not parameterised on purpose - see the class docblock
      .eq('status', 'published');

    if (options?.language) {
      query = query.eq('language', options.language);
    }

    if (options?.categories?.length) {
      query = query.overlaps('categories', options.categories);
    }

    if (options?.tags?.length) {
      query = query.overlaps('tags', options.tags);
    }

    query = query.order(resolveSortColumn(options?.sortBy), {
      ascending: options?.sortDirection !== 'desc',
      nullsFirst: false,
    });

    // `limit: Infinity` is passed by the sitemap to mean "no pagination", and
    // Postgres range headers cannot express that.
    const limit = options?.limit;
    const offset = options?.offset ?? 0;

    if (typeof limit === 'number' && Number.isFinite(limit)) {
      query = query.range(offset, offset + limit - 1);
    } else if (offset > 0) {
      query = query.range(offset, offset + 1000);
    }

    const { data, error, count } = await query;

    if (error) {
      throw error;
    }

    return {
      total: count ?? data.length,
      items: data.map((row) => mapPost(row, options?.content !== false)),
    };
  }

  async getContentItemBySlug(params: { slug: string; collection: string }) {
    if (params.collection !== POSTS_COLLECTION) {
      return undefined;
    }

    const client = getSupabaseServerAdminClient();

    const { data, error } = await client
      .from('blog_posts')
      .select('*')
      .eq('slug', params.slug)
      // deliberately ignores any caller-supplied status - see the class docblock
      .eq('status', 'published')
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data ? mapPost(data, true) : undefined;
  }

  /**
   * Categories and tags are stored as text[] on the post rather than in their
   * own tables, since nothing in the public UI browses by them yet. These
   * derive the distinct set from published posts so the CmsClient contract is
   * satisfied without four extra tables to maintain.
   */
  async getCategories(options?: Cms.GetCategoriesOptions) {
    return this.getTaxonomy('categories', options);
  }

  async getCategoryBySlug(slug: string) {
    const categories = await this.getCategories({ slugs: [slug] });

    return categories[0];
  }

  async getTags(options?: Cms.GetTagsOptions) {
    return this.getTaxonomy('tags', options);
  }

  async getTagBySlug(slug: string) {
    const tags = await this.getTags({ slugs: [slug] });

    return tags[0];
  }

  private async getTaxonomy(
    column: 'categories' | 'tags',
    options?: { slugs?: string[]; limit?: number; offset?: number },
  ) {
    const client = getSupabaseServerAdminClient();

    // both columns are selected rather than just `column` so the row type stays
    // a single shape instead of a union that cannot be indexed dynamically
    const { data, error } = await client
      .from('blog_posts')
      .select('categories, tags')
      .eq('status', 'published');

    if (error) {
      throw error;
    }

    const names = new Set<string>();

    for (const row of data) {
      for (const value of row[column] ?? []) {
        names.add(value);
      }
    }

    let items = Array.from(names)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ id: slugify(name), name, slug: slugify(name) }));

    if (options?.slugs?.length) {
      const wanted = new Set(options.slugs);
      items = items.filter((item) => wanted.has(item.slug));
    }

    const offset = options?.offset ?? 0;

    return typeof options?.limit === 'number' && Number.isFinite(options.limit)
      ? items.slice(offset, offset + options.limit)
      : items.slice(offset);
  }
}

function resolveSortColumn(sortBy: Cms.GetContentItemsOptions['sortBy']) {
  switch (sortBy) {
    case 'title':
      return 'title';
    case 'order':
      // there is no explicit ordering column for posts; newest-first is the
      // only meaningful order for a blog
      return 'published_at';
    case 'publishedAt':
    default:
      return 'published_at';
  }
}

function mapPost(row: BlogPostRow, includeContent: boolean): Cms.ContentItem {
  return {
    id: row.id,
    title: row.title,
    label: row.title,
    url: `/blog/${row.slug}`,
    description: row.description ?? undefined,
    content: includeContent ? row.content : '',
    // published_at is stamped by a trigger whenever status becomes 'published',
    // so it is always present for the rows this client returns. created_at is a
    // defensive fallback for rows backfilled outside the trigger.
    publishedAt: row.published_at ?? row.created_at ?? new Date().toISOString(),
    image: row.image_url ?? undefined,
    status: row.status,
    slug: row.slug,
    categories: (row.categories ?? []).map(toTaxonomy),
    tags: (row.tags ?? []).map(toTaxonomy),
    order: 0,
    children: [],
    parentId: undefined,
  };
}

function toTaxonomy(name: string) {
  return { id: slugify(name), name, slug: slugify(name) };
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function createSupabaseCmsClient() {
  return new SupabaseCmsClient();
}
