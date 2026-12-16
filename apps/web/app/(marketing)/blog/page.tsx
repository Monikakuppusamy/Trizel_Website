import { cache } from 'react';

import type { Metadata } from 'next';

import { createCmsClient } from '@kit/cms';
import { getLogger } from '@kit/shared/logger';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
// Removed If import - using plain conditional rendering instead
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

// local imports
import { SitePageHeader } from '../_components/site-page-header';
import { BlogPagination } from './_components/blog-pagination';
import { PostPreview } from './_components/post-preview';

interface BlogPageProps {
  searchParams: Promise<{ page?: string }>;
}

const BLOG_POSTS_PER_PAGE = 10;

export const generateMetadata = async (
  props: BlogPageProps,
): Promise<Metadata> => {
  const { t, resolvedLanguage } = await createI18nServerInstance();
  const searchParams = await props.searchParams;
  const limit = BLOG_POSTS_PER_PAGE;

  const page = searchParams.page ? parseInt(searchParams.page) : 0;
  const offset = page * limit;

  const { total } = await getContentItems(resolvedLanguage, limit, offset);

  return {
    title: t('marketing:blog'),
    description: t('marketing:blogSubtitle'),
    pagination: {
      previous: page > 0 ? `/blog?page=${page - 1}` : undefined,
      next: offset + limit < total ? `/blog?page=${page + 1}` : undefined,
    },
  };
};

const getContentItems = cache(
  async (language: string | undefined, limit: number, offset: number) => {
    // 'supabase' explicitly: blog posts are database-backed, while docs and
    // changelog still resolve through the default (Keystatic) client
    const client = await createCmsClient('supabase');
    const logger = await getLogger();

    try {
      const result = await client.getContentItems({
        collection: 'posts',
        limit,
        offset,
        language,
        content: false,
        sortBy: 'publishedAt',
        sortDirection: 'desc',
      });

      return { ...result, failed: false };
    } catch (error) {
      logger.error({ error }, 'Failed to load blog posts');

      // `failed` rather than an empty list: a misconfigured CMS_CLIENT used to
      // render as "No posts found", which reads as an empty blog and hid a real
      // outage. The read is still swallowed so generateMetadata and the page
      // header keep working - the page just says so instead of lying.
      return { total: 0, items: [], failed: true };
    }
  },
);

async function BlogPage(props: BlogPageProps) {
  const { t, resolvedLanguage: language } = await createI18nServerInstance();
  const searchParams = await props.searchParams;

  const limit = BLOG_POSTS_PER_PAGE;
  const page = searchParams.page ? parseInt(searchParams.page) : 0;
  const offset = page * limit;

  const {
    total,
    items: posts,
    failed,
  } = await getContentItems(language, limit, offset);

  return (
    <>
      <SitePageHeader
        eyebrow={t('marketing:landing.pages.blogEyebrow')}
        title={t('marketing:blog')}
        subtitle={t('marketing:blogSubtitle')}
      />

      <div
        className={
          'mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 pt-4 pb-16'
        }
      >
        {failed ? (
          <Alert variant={'destructive'}>
            <AlertTitle>
              <Trans i18nKey={'marketing:postsLoadError'} />
            </AlertTitle>

            <AlertDescription>
              <Trans i18nKey={'marketing:postsLoadErrorDescription'} />
            </AlertDescription>
          </Alert>
        ) : posts.length > 0 ? (
          <>
            <PostsGridList>
              {posts.map((post, idx) => {
                return <PostPreview key={idx} post={post} />;
              })}
            </PostsGridList>

            <div>
              <BlogPagination
                currentPage={page}
                canGoToNextPage={offset + limit < total}
                canGoToPreviousPage={page > 0}
              />
            </div>
          </>
        ) : (
          <p className="border-border text-muted-foreground rounded-[12px] border bg-[var(--surface)] p-10 text-center text-sm">
            <Trans i18nKey="marketing:noPosts" />
          </p>
        )}
      </div>
    </>
  );
}

export default withI18n(BlogPage);

function PostsGridList({ children }: React.PropsWithChildren) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {children}
    </div>
  );
}
