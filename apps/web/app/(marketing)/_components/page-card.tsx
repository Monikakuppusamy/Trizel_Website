import { cn } from '@kit/ui/utils';

/**
 * A flat panel for the body of a public page (the contact form, a short notice): the surface colour, a 1px border and
 * the 12px corner (--radius-xl). No shadow: the design system keeps elevation for menus and dialogs.
 */
export function PageCard({
  children,
  className,
}: React.PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={cn(
        'border-border rounded-[12px] border bg-[var(--surface)] p-6 md:p-8',
        className,
      )}
    >
      {children}
    </div>
  );
}
