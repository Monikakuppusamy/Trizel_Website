import Link from 'next/link';

import { Cms } from '@kit/cms';
import { If } from '@kit/ui/if';

import { CoverImage } from '~/(marketing)/blog/_components/cover-image';
import { DateFormatter } from '~/(marketing)/blog/_components/date-formatter';

type Props = {
  post: Cms.ContentItem;
  preloadImage?: boolean;
  imageHeight?: string | number;
};

const DEFAULT_IMAGE_HEIGHT = 180;

/**
 * A post on the blog list: a flat panel with a 1px border and the 12px corner. On hover only the border turns to the
 * accent, a state change, as the design system allows; nothing lifts.
 */
export function PostPreview({
  post,
  preloadImage,
  imageHeight,
}: React.PropsWithChildren<Props>) {
  const { title, image, publishedAt, description } = post;
  const height = imageHeight ?? DEFAULT_IMAGE_HEIGHT;

  const slug = `/blog/${post.slug}`;

  return (
    <Link
      href={slug}
      className="border-border hover:border-primary flex h-full flex-col overflow-hidden rounded-[12px] border bg-[var(--surface)] no-underline transition-colors duration-150 ease-out"
    >
      <If condition={image}>
        {(imageUrl) => (
          <div
            className="border-border relative w-full border-b"
            style={{ height }}
          >
            <CoverImage
              preloadImage={preloadImage}
              title={title}
              src={imageUrl}
              className="rounded-none"
            />
          </div>
        )}
      </If>

      <div className="flex flex-1 flex-col p-5">
        <p className="text-muted-foreground text-xs">
          <DateFormatter dateString={publishedAt} />
        </p>

        <h2 className="font-heading text-foreground mt-2 text-base leading-snug font-semibold">
          {title}
        </h2>

        <p
          className="text-muted-foreground mt-2 text-sm leading-relaxed"
          dangerouslySetInnerHTML={{ __html: trimText(description ?? '', 160) }}
        />
      </div>
    </Link>
  );
}

function trimText(text: string, maxLength: number) {
  return text.length > maxLength ? text.slice(0, maxLength) + '...' : text;
}
