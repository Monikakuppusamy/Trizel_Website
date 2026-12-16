/**
 * A legal page's text: one column at a reading width, left-aligned with the page title above it. Flat, as the design
 * system asks: no panel around the text.
 */
export function LegalDocument({
  updated,
  children,
}: React.PropsWithChildren<{
  /** When the text last changed, as it should read. */
  updated?: string;
}>) {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 pt-4 pb-16">
      <div className="max-w-3xl">
        {updated ? (
          <p className="text-muted-foreground border-border mb-8 border-b pb-4 text-sm">
            {updated}
          </p>
        ) : null}

        <article className="markdoc">{children}</article>
      </div>
    </section>
  );
}
