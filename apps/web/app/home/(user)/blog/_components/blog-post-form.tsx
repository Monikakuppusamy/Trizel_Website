'use client';

import { useRef, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { If } from '@kit/ui/if';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Textarea } from '@kit/ui/textarea';

import {
  BlogPostFormSchema,
  slugifyTitle,
} from '../_lib/schemas/blog-post.schema';
import {
  createBlogPostAction,
  updateBlogPostAction,
} from '../_lib/server/server-actions';
import { BlogImageUpload } from './blog-image-upload';

interface BlogPostFormProps {
  isEditor: boolean;
  userId: string;
  post?: {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    image_url: string | null;
    content: string;
    status: string;
    categories: string[];
    tags: string[];
  };
}

export function BlogPostForm({ post, isEditor, userId }: BlogPostFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  const form = useForm({
    resolver: zodResolver(BlogPostFormSchema),
    defaultValues: {
      title: post?.title ?? '',
      slug: post?.slug ?? '',
      description: post?.description ?? '',
      imageUrl: post?.image_url ?? '',
      content: post?.content ?? '',
      status: (post?.status as 'draft' | 'review' | 'published') ?? 'draft',
      categories: (post?.categories ?? []).join(', '),
      tags: (post?.tags ?? []).join(', '),
    },
  });

  const title = useWatch({ control: form.control, name: 'title' });

  // only fill the slug while it is untouched - changing the slug of a published
  // post breaks its live URL, so it is never rewritten automatically
  const onTitleBlur = () => {
    if (!form.getValues('slug') && title) {
      form.setValue('slug', slugifyTitle(title), { shouldValidate: true });
    }
  };

  /**
   * Drops the Markdown image at the caret so an upload lands where the author
   * was typing, rather than always at the end of the post.
   */
  const insertImageIntoContent = (url: string) => {
    const markdown = `![](${url})`;
    const current = form.getValues('content') ?? '';
    const element = contentRef.current;

    if (!element) {
      form.setValue('content', `${current}\n\n${markdown}`, {
        shouldValidate: true,
        shouldDirty: true,
      });

      return;
    }

    const start = element.selectionStart ?? current.length;
    const end = element.selectionEnd ?? start;

    form.setValue(
      'content',
      `${current.slice(0, start)}${markdown}${current.slice(end)}`,
      { shouldValidate: true, shouldDirty: true },
    );
  };

  const onSubmit = form.handleSubmit((data) => {
    startTransition(async () => {
      const action = post
        ? updateBlogPostAction({ ...data, id: post.id })
        : createBlogPostAction(data);

      try {
        await toast.promise(action, {
          loading: post ? 'Saving post...' : 'Creating post...',
          success: post ? 'Post saved' : 'Post created',
          error: (error: Error) =>
            // the publishing trigger raises a readable message for authors who
            // try to publish, so surface it rather than a generic failure
            error?.message?.includes('editors')
              ? 'Only blog editors can publish posts'
              : 'Could not save this post',
        });

        router.push('/home/blog');
        router.refresh();
      } catch {
        // toast.promise already reported it
      }
    });
  });

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} className={'flex flex-col gap-y-6'}>
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>

          <CardContent className={'flex flex-col gap-y-4'}>
            <FormField
              name={'title'}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      onBlur={() => {
                        field.onBlur();
                        onTitleBlur();
                      }}
                      data-test={'blog-post-title-input'}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              name={'slug'}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Slug</FormLabel>
                  <FormControl>
                    <Input {...field} data-test={'blog-post-slug-input'} />
                  </FormControl>
                  <FormDescription>
                    The post will live at /blog/{field.value || 'your-slug'}.
                    <If condition={post?.status === 'published'}>
                      {' '}
                      Changing this breaks the existing public URL.
                    </If>
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              name={'description'}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea {...field} rows={2} />
                  </FormControl>
                  <FormDescription>
                    Shown on the blog index and used for search and social
                    previews.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              name={'imageUrl'}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cover image</FormLabel>

                  <BlogImageUpload
                    userId={userId}
                    value={field.value || undefined}
                    onUploaded={(url) =>
                      form.setValue('imageUrl', url, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    onCleared={() =>
                      form.setValue('imageUrl', '', {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                  />

                  {/* kept as a plain input too: existing posts reference paths
                      like /images/posts/x.jpg that were never in the bucket */}
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={'…or paste an image URL'}
                      data-test={'blog-post-image-input'}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className={'grid gap-4 md:grid-cols-2'}>
              <FormField
                name={'categories'}
                control={form.control}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Categories</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder={'Logistics, Product'} />
                    </FormControl>
                    <FormDescription>Comma separated.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                name={'tags'}
                control={form.control}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tags</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder={'freight, ai'} />
                    </FormControl>
                    <FormDescription>Comma separated.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className={'flex flex-row items-center justify-between'}>
            <CardTitle>Content</CardTitle>

            <BlogImageUpload
              compact
              userId={userId}
              label={'Insert image'}
              onUploaded={insertImageIntoContent}
            />
          </CardHeader>

          <CardContent>
            <FormField
              name={'content'}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Textarea
                      {...field}
                      ref={(element) => {
                        field.ref(element);
                        // second reference so uploads can be inserted at the caret
                        contentRef.current = element;
                      }}
                      rows={20}
                      className={'font-mono text-sm'}
                      placeholder={'## Your heading\n\nWrite in Markdown...'}
                      data-test={'blog-post-content-input'}
                    />
                  </FormControl>
                  <FormDescription>
                    Markdown. Raw HTML is not rendered.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Publishing</CardTitle>
          </CardHeader>

          <CardContent>
            <FormField
              name={'status'}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Status</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger data-test={'blog-post-status-select'}>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>

                    <SelectContent>
                      <SelectItem value={'draft'}>Draft</SelectItem>
                      <SelectItem value={'review'}>Ready for review</SelectItem>

                      {/* the database trigger rejects this for non-editors, so
                          the option is hidden rather than shown and refused */}
                      <If condition={isEditor}>
                        <SelectItem value={'published'}>Published</SelectItem>
                      </If>
                    </SelectContent>
                  </Select>

                  <FormDescription>
                    <If
                      condition={isEditor}
                      fallback={
                        'Set to "Ready for review" when you want an editor to publish it.'
                      }
                    >
                      Publishing takes effect on the public blog immediately.
                    </If>
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <div className={'flex justify-end gap-x-2'}>
          <Button
            type={'button'}
            variant={'outline'}
            onClick={() => router.push('/home/blog')}
          >
            Cancel
          </Button>

          <Button
            type={'submit'}
            disabled={isPending}
            data-test={'blog-post-submit-button'}
          >
            {post ? 'Save changes' : 'Create post'}
          </Button>
        </div>
      </form>
    </Form>
  );
}
