'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateBlogPostSchema,
  DeleteBlogPostSchema,
  UpdateBlogPostSchema,
  parseCommaSeparated,
} from '../schemas/blog-post.schema';

/**
 * Public blog pages are statically cached, so every mutation has to invalidate
 * both the index and the post's own URL - otherwise a publish would not appear
 * until the next deploy, which is the whole problem this feature exists to fix.
 */
function revalidateBlog(slug?: string) {
  revalidatePath('/blog');
  revalidatePath('/sitemap.xml');

  if (slug) {
    revalidatePath(`/blog/${slug}`);
  }
}

/**
 * No explicit permission check here on purpose: RLS on public.blog_posts decides
 * whether the insert is allowed, and the blog_posts_protect_publishing trigger
 * rejects a non-editor trying to publish. Re-checking in TypeScript would risk
 * drifting from the database rules rather than reinforcing them.
 */
export const createBlogPostAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = { name: 'blog.create', userId: user.id, slug: data.slug };

    logger.info(ctx, 'Creating blog post');

    const client = getSupabaseServerClient();

    const { data: created, error } = await client
      .from('blog_posts')
      .insert({
        title: data.title,
        slug: data.slug,
        description: data.description || null,
        image_url: data.imageUrl || null,
        content: data.content,
        status: data.status,
        categories: parseCommaSeparated(data.categories),
        tags: parseCommaSeparated(data.tags),
        author_id: user.id,
      })
      .select('id, slug')
      .single();

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to create blog post');

      throw error;
    }

    logger.info({ ...ctx, postId: created.id }, 'Blog post created');

    revalidateBlog(created.slug);

    return { success: true, id: created.id };
  },
  {
    auth: true,
    schema: CreateBlogPostSchema,
  },
);

export const updateBlogPostAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = { name: 'blog.update', userId: user.id, postId: data.id };

    logger.info(ctx, 'Updating blog post');

    const client = getSupabaseServerClient();

    // the slug may be changing, so the old URL needs invalidating too
    const { data: existing } = await client
      .from('blog_posts')
      .select('slug')
      .eq('id', data.id)
      .maybeSingle();

    const { data: updated, error } = await client
      .from('blog_posts')
      .update({
        title: data.title,
        slug: data.slug,
        description: data.description || null,
        image_url: data.imageUrl || null,
        content: data.content,
        status: data.status,
        categories: parseCommaSeparated(data.categories),
        tags: parseCommaSeparated(data.tags),
      })
      .eq('id', data.id)
      .select('id, slug')
      .single();

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to update blog post');

      throw error;
    }

    logger.info(ctx, 'Blog post updated');

    revalidateBlog(updated.slug);

    if (existing?.slug && existing.slug !== updated.slug) {
      revalidateBlog(existing.slug);
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateBlogPostSchema,
  },
);

export const deleteBlogPostAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = { name: 'blog.delete', userId: user.id, postId: data.id };

    logger.info(ctx, 'Deleting blog post');

    const client = getSupabaseServerClient();

    const { data: existing } = await client
      .from('blog_posts')
      .select('slug')
      .eq('id', data.id)
      .maybeSingle();

    const { error } = await client.from('blog_posts').delete().eq('id', data.id);

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to delete blog post');

      throw error;
    }

    logger.info(ctx, 'Blog post deleted');

    revalidateBlog(existing?.slug);

    return { success: true };
  },
  {
    auth: true,
    schema: DeleteBlogPostSchema,
  },
);
