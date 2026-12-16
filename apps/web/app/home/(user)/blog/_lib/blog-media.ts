import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Must stay in sync with the blog_media bucket definition in
 * 20260810120000_create_blog_portal.sql. Validating here as well only produces a
 * better error message - storage rejects a mismatch regardless.
 */
export const BLOG_MEDIA_BUCKET = 'blog_media';

export const BLOG_MEDIA_ACCEPTED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

export const BLOG_MEDIA_MAX_BYTES = 10 * 1024 * 1024;

export function validateBlogMediaFile(file: File) {
  if (!BLOG_MEDIA_ACCEPTED_TYPES.includes(file.type)) {
    return 'Use a JPEG, PNG, WebP, GIF or AVIF image.';
  }

  if (file.size > BLOG_MEDIA_MAX_BYTES) {
    return 'Images must be 10MB or smaller.';
  }

  return null;
}

function fileExtension(file: File) {
  const fromName = file.name.split('.').pop()?.toLowerCase();

  if (fromName && /^[a-z0-9]{1,5}$/.test(fromName)) {
    return fromName;
  }

  return file.type.split('/')[1] ?? 'bin';
}

/**
 * Uploads to `<user_id>/<uuid>.<ext>`.
 *
 * The leading folder is not cosmetic: the blog_media_insert policy checks
 * `(storage.foldername(name))[1] = auth.uid()`, so uploading anywhere else is
 * rejected. It is also what lets an author delete their own uploads without
 * being able to touch anyone else's.
 */
export async function uploadBlogMedia({
  client,
  file,
  userId,
}: {
  client: SupabaseClient;
  file: File;
  userId: string;
}) {
  const validationError = validateBlogMediaFile(file);

  if (validationError) {
    throw new Error(validationError);
  }

  const path = `${userId}/${crypto.randomUUID()}.${fileExtension(file)}`;

  const { error } = await client.storage
    .from(BLOG_MEDIA_BUCKET)
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    throw error;
  }

  // the bucket is public, so this URL needs no signing and never expires
  const { data } = client.storage.from(BLOG_MEDIA_BUCKET).getPublicUrl(path);

  return data.publicUrl;
}
