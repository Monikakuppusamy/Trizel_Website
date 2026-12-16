/*
 * Rollback for 20260810120000_create_blog_portal.sql
 *
 * WARNING: dropping public.blog_posts destroys every post authored through the
 * portal. Export the table first if any real content exists:
 *
 *   copy (select * from public.blog_posts) to stdout with csv header;
 *
 * After rolling back, point the blog routes back at the Keystatic client
 * (createCmsClient('keystatic')) or they will fail to resolve an adapter.
 */

drop policy if exists blog_media_delete on storage.objects;

drop policy if exists blog_media_update on storage.objects;

drop policy if exists blog_media_insert on storage.objects;

drop policy if exists blog_media_read on storage.objects;

-- objects must be removed before the bucket row will delete
delete from storage.objects
where
  bucket_id = 'blog_media';

delete from storage.buckets
where
  id = 'blog_media';

drop trigger if exists blog_posts_protect_publishing on public.blog_posts;

drop function if exists kit.protect_blog_post_publishing ();

drop table if exists public.blog_posts;

drop table if exists public.blog_members;

drop function if exists public.is_blog_editor ();

drop function if exists public.is_blog_member ();

drop type if exists public.blog_member_role;

drop type if exists public.blog_post_status;
