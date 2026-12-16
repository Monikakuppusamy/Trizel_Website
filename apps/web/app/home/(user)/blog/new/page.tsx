import { notFound } from 'next/navigation';

import { PageBody } from '@kit/ui/page';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { HomeLayoutPageHeader } from '../../_components/home-page-header';
import { BlogPostForm } from '../_components/blog-post-form';
import { loadBlogMembership } from '../_lib/server/blog-portal.loader';

export const generateMetadata = async () => {
  return {
    title: 'New post',
  };
};

async function NewBlogPostPage() {
  const [{ isMember, isEditor }, user] = await Promise.all([
    loadBlogMembership(),
    requireUserInServerComponent(),
  ]);

  if (!isMember) {
    notFound();
  }

  return (
    <>
      <HomeLayoutPageHeader
        title={'New post'}
        description={'Draft a new post for the public blog.'}
      />

      <PageBody>
        <BlogPostForm isEditor={isEditor} userId={user.id} />
      </PageBody>
    </>
  );
}

export default NewBlogPostPage;
