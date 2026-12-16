import React from 'react';

export function DraftPostBadge({ children }: React.PropsWithChildren) {
  return (
    <span className="rounded-[6px] bg-[var(--warn-wash)] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--warn-ink)] uppercase">
      {children}
    </span>
  );
}
