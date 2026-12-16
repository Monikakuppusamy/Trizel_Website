import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Plus } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { PageBody } from '@kit/ui/page';

import { HomeLayoutPageHeader } from '../_components/home-page-header';
import { BlogPostsList } from './_components/blog-posts-list';
import {
  loadBlogMembership,
  loadBlogPosts,
} from './_lib/server/blog-portal.loader';

export const generateMetadata = async () => {
  return {
    title: 'Blog',
  };
};

async function BlogPortalPage() {
  const { isMember, isEditor } = await loadBlogMembership();

  // 404 rather than a "forbidden" screen: someone who is not a blog member has
  // no reason to learn that this route exists.
  if (!isMember) {
    notFound();
  }

  const posts = await loadBlogPosts();

  return (
    <>
      <HomeLayoutPageHeader
        title={'Blog'}
        description={'Write, review and publish posts on the public blog.'}
      />

      <PageBody>
        <div className={'flex flex-col gap-y-6'}>
          <div className={'flex items-center justify-between'}>
            <p className={'text-muted-foreground text-sm'}>
              {posts.length === 1 ? '1 post' : `${posts.length} posts`}
            </p>

            <Button asChild data-test={'blog-new-post-button'}>
              <Link href={'/home/blog/new'}>
                <Plus className={'mr-2 h-4 w-4'} />
                New post
              </Link>
            </Button>
          </div>

          <BlogPostsList posts={posts} isEditor={isEditor} />
        </div>
      </PageBody>
    </>
  );
}

export default BlogPortalPage;
