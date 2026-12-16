import { notFound } from 'next/navigation';

import { PageBody } from '@kit/ui/page';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { HomeLayoutPageHeader } from '../../_components/home-page-header';
import { BlogPostForm } from '../_components/blog-post-form';
import {
  loadBlogMembership,
  loadBlogPost,
} from '../_lib/server/blog-portal.loader';

interface EditBlogPostPageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = async () => {
  return {
    title: 'Edit post',
  };
};

async function EditBlogPostPage({ params }: EditBlogPostPageProps) {
  const { id } = await params;

  const [{ isMember, isEditor }, user] = await Promise.all([
    loadBlogMembership(),
    requireUserInServerComponent(),
  ]);

  if (!isMember) {
    notFound();
  }

  // RLS decides visibility: an author who does not own this draft simply gets
  // no row back, which is indistinguishable from the post not existing.
  const post = await loadBlogPost(id);

  if (!post) {
    notFound();
  }

  return (
    <>
      <HomeLayoutPageHeader
        title={'Edit post'}
        description={post.title}
      />

      <PageBody>
        <BlogPostForm post={post} isEditor={isEditor} userId={user.id} />
      </PageBody>
    </>
  );
}

export default EditBlogPostPage;
