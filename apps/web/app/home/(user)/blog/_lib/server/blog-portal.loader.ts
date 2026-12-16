import 'server-only';

import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Blog membership for the current user.
 *
 * `is_blog_member` / `is_blog_editor` are SECURITY DEFINER functions that report
 * only on the caller, so there is nothing to authorize here beyond being signed
 * in - and RLS still governs every row the portal reads or writes.
 */
export const loadBlogMembership = cache(async () => {
  const client = getSupabaseServerClient();

  const [memberResult, editorResult] = await Promise.all([
    client.rpc('is_blog_member'),
    client.rpc('is_blog_editor'),
  ]);

  if (memberResult.error) {
    throw memberResult.error;
  }

  if (editorResult.error) {
    throw editorResult.error;
  }

  return {
    isMember: memberResult.data ?? false,
    isEditor: editorResult.data ?? false,
  };
});

/**
 * Every post the current user is allowed to see. RLS decides the rows: authors
 * get published posts plus their own drafts, editors get everything.
 */
export const loadBlogPosts = cache(async () => {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('blog_posts')
    .select(
      'id, slug, title, description, status, published_at, updated_at, author_id, image_url',
    )
    .order('updated_at', { ascending: false, nullsFirst: false });

  if (error) {
    throw error;
  }

  return data;
});

export const loadBlogPost = cache(async (id: string) => {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('blog_posts')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
});
