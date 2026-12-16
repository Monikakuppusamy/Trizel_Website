import { Cms } from '@kit/cms';
import { If } from '@kit/ui/if';

import { CoverImage } from './cover-image';
import { DateFormatter } from './date-formatter';

/** A post's title, as the other public pages show theirs (SitePageHeader): on the page itself, left-aligned, the H1 size. */
export function PostHeader({ post }: { post: Cms.ContentItem }) {
  const { title, publishedAt, description, image } = post;

  return (
    <div className="flex flex-1 flex-col">
      <div>
        <div className="mx-auto w-full max-w-3xl px-6 pt-12 pb-6 lg:pt-16">
          <p className="text-muted-foreground text-sm">
            <DateFormatter dateString={publishedAt} />
          </p>

          <h1 className="font-heading text-foreground mt-2 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
            {title}
          </h1>

          <p
            className="text-muted-foreground mt-3 text-base leading-relaxed"
            dangerouslySetInnerHTML={{ __html: description ?? '' }}
          />
        </div>
      </div>

      <If condition={image}>
        {(imageUrl) => (
          <div className="border-border relative mx-auto mt-4 flex h-[360px] w-full max-w-3xl justify-center overflow-hidden rounded-[12px] border">
            <CoverImage
              preloadImage
              className="rounded-none"
              title={title}
              src={imageUrl}
            />
          </div>
        )}
      </If>
    </div>
  );
}
