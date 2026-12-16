import { cn } from '@kit/ui/utils';

/**
 * The title of every public page other than the home page (contact, the legal pages, the blog, and the docs,
 * changelog, FAQ and pricing pages when they are on). It sits on the page itself, not in a band of its own: the label,
 * the title at the H1 size (32px) and the line under it at 16px, left-aligned with the content that follows.
 */
export function SitePageHeader({
  title,
  subtitle,
  eyebrow,
  className = '',
}: {
  title: string;
  subtitle: string;
  /** A short label above the title, e.g. "Legal". */
  eyebrow?: string;
  /** Kept for the pages that passed it; the band always spans the page and aligns with the body. */
  container?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="mx-auto w-full max-w-6xl px-6 pt-12 pb-8 lg:pt-16">
        {eyebrow ? (
          <p className="text-primary text-xs font-semibold tracking-[0.08em] uppercase">
            {eyebrow}
          </p>
        ) : null}

        <h1 className="font-heading text-foreground mt-2 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
          {title}
        </h1>

        <p className="text-muted-foreground mt-2 max-w-2xl text-base leading-relaxed">
          {subtitle}
        </p>
      </div>
    </div>
  );
}
