import type { Cms } from '@kit/cms';
import { ContentRenderer } from '@kit/cms';

import { PostHeader } from './post-header';

export function Post({
  post,
  content,
}: {
  post: Cms.ContentItem;
  content: unknown;
}) {
  return (
    <div>
      <PostHeader post={post} />

      <div className={'mx-auto flex w-full max-w-3xl flex-col px-6 pt-4 pb-16'}>
        <article className="markdoc">
          {/* posts are stored as Markdown in the database, so they need the
              supabase renderer rather than the default Keystatic one */}
          <ContentRenderer content={content} type={'supabase'} />
        </article>
      </div>
    </div>
  );
}
