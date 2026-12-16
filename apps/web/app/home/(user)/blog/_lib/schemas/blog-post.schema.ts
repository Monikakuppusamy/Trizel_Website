import { z } from 'zod';

/**
 * Must match the blog_posts_slug_format_check constraint in
 * 20260810120000_create_blog_portal.sql, so an invalid slug is rejected in the
 * form rather than surfacing as a database error.
 */
const SlugSchema = z
  .string()
  .min(1, { message: 'A slug is required' })
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Use lowercase letters, numbers and single hyphens only',
  });

/**
 * `pending` exists in the database enum (it mirrors Cms.ContentItemStatus) but
 * is not offered in the portal - there is no workflow that produces it.
 */
export const BlogPostStatusSchema = z.enum(['draft', 'review', 'published']);

/**
 * Categories and tags stay as raw comma-separated strings through the schema.
 *
 * A zod `.transform()` here would make the schema's input and output types
 * differ, which react-hook-form's resolver cannot reconcile (it infers a single
 * form shape). The split to string[] happens in the server action instead - see
 * parseCommaSeparated below.
 */
const CsvListSchema = z.string().max(500).optional();

export const BlogPostFormSchema = z.object({
  title: z.string().min(1, { message: 'A title is required' }).max(200),
  slug: SlugSchema,
  description: z.string().max(500).optional(),
  /**
   * Either an absolute URL (what the uploader produces) or a site-relative path.
   * Relative paths matter: posts imported from the old Keystatic files reference
   * things like /images/posts/indie-hacker.webp, which a strict .url() check
   * would reject the moment someone opened one of them to edit.
   */
  imageUrl: z
    .string()
    .refine(
      (value) =>
        value === '' || value.startsWith('/') || /^https?:\/\//.test(value),
      { message: 'Use an uploaded image, an https:// URL, or a /path' },
    )
    .optional(),
  content: z.string().min(1, { message: 'The post body cannot be empty' }),
  status: BlogPostStatusSchema,
  categories: CsvListSchema,
  tags: CsvListSchema,
});

export const CreateBlogPostSchema = BlogPostFormSchema;

export const UpdateBlogPostSchema = BlogPostFormSchema.extend({
  id: z.string().uuid(),
});

export const DeleteBlogPostSchema = z.object({
  id: z.string().uuid(),
});

export type BlogPostFormData = z.input<typeof BlogPostFormSchema>;

/**
 * Splits the comma-separated category/tag inputs into the text[] columns.
 * Empty entries are dropped so "a, , b" does not store a blank tag.
 */
export function parseCommaSeparated(value: string | undefined) {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Derives a URL-safe slug from a title. Mirrors the database constraint so the
 * generated value is always accepted.
 */
export function slugifyTitle(title: string) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160)
    .replace(/-+$/g, '');
}
