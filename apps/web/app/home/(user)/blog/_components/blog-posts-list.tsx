'use client';

import { useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { ExternalLink, Trash2 } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { If } from '@kit/ui/if';
import { toast } from '@kit/ui/sonner';

import { deleteBlogPostAction } from '../_lib/server/server-actions';

type BlogPostListItem = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  status: string;
  published_at: string | null;
  updated_at: string | null;
};

const STATUS_VARIANTS: Record<
  string,
  'default' | 'secondary' | 'outline' | 'destructive'
> = {
  published: 'default',
  review: 'secondary',
  draft: 'outline',
  pending: 'outline',
};

export function BlogPostsList({
  posts,
  isEditor,
}: {
  posts: BlogPostListItem[];
  isEditor: boolean;
}) {
  if (!posts.length) {
    return (
      <Card>
        <CardContent className={'py-12 text-center'}>
          <p className={'text-muted-foreground text-sm'}>
            No posts yet. Create your first one to get started.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className={'flex flex-col gap-y-3'} data-test={'blog-posts-list'}>
      {posts.map((post) => (
        <BlogPostRow key={post.id} post={post} isEditor={isEditor} />
      ))}
    </div>
  );
}

function BlogPostRow({
  post,
  isEditor,
}: {
  post: BlogPostListItem;
  isEditor: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const onDelete = () => {
    // authors may only delete their own drafts; RLS returns a no-op rather than
    // an error if that is not the case, so the list is refreshed either way
    if (!window.confirm(`Delete "${post.title}"? This cannot be undone.`)) {
      return;
    }

    startTransition(async () => {
      await toast.promise(deleteBlogPostAction({ id: post.id }), {
        loading: 'Deleting post...',
        success: 'Post deleted',
        error: 'Could not delete this post',
      });

      router.refresh();
    });
  };

  return (
    <Card data-test={'blog-post-row'} data-post-id={post.id}>
      <CardContent className={'flex items-center justify-between gap-x-4 py-4'}>
        <div className={'flex min-w-0 flex-col gap-y-1'}>
          <div className={'flex items-center gap-x-2'}>
            <Link
              href={`/home/blog/${post.id}`}
              className={'truncate font-medium hover:underline'}
            >
              {post.title}
            </Link>

            <Badge variant={STATUS_VARIANTS[post.status] ?? 'outline'}>
              {post.status}
            </Badge>
          </div>

          <p className={'text-muted-foreground truncate text-sm'}>
            /blog/{post.slug}
          </p>
        </div>

        <div className={'flex shrink-0 items-center gap-x-2'}>
          <If condition={post.status === 'published'}>
            <Button variant={'ghost'} size={'sm'} asChild>
              <Link href={`/blog/${post.slug}`} target={'_blank'}>
                <ExternalLink className={'h-4 w-4'} />
                <span className={'sr-only'}>View published post</span>
              </Link>
            </Button>
          </If>

          <Button variant={'outline'} size={'sm'} asChild>
            <Link href={`/home/blog/${post.id}`}>Edit</Link>
          </Button>

          {/* published posts can only be removed by an editor */}
          <If condition={isEditor || post.status === 'draft'}>
            <Button
              variant={'ghost'}
              size={'sm'}
              disabled={isPending}
              onClick={onDelete}
              data-test={'blog-delete-post-button'}
            >
              <Trash2 className={'text-destructive h-4 w-4'} />
              <span className={'sr-only'}>Delete post</span>
            </Button>
          </If>
        </div>
      </CardContent>
    </Card>
  );
}
