'use client';

import { useState } from 'react';

import { ChevronDown, ChevronRight } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Trans } from '@kit/ui/trans';

import type { PoUploadHistoryEntry } from '../_lib/po-schemas';

const dateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatDate(isoString: string): string {
  try {
    return dateFormatter.format(new Date(isoString));
  } catch {
    return isoString;
  }
}

interface PoUploadHistoryProps {
  entries: PoUploadHistoryEntry[];
}

export function PoUploadHistory({ entries }: PoUploadHistoryProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div data-test="po-upload-history-section" className="rounded-md border">
      <div
        className="bg-muted/40 flex cursor-pointer items-center gap-2 rounded-md px-4 py-3"
        onClick={() => setIsExpanded((p) => !p)}
        data-test="po-upload-history-toggle"
        role="button"
        aria-expanded={isExpanded}
      >
        {isExpanded ? (
          <ChevronDown className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0" />
        )}
        <span className="text-sm font-semibold">
          <Trans
            i18nKey="purchase-orders:detail.uploadHistory.title"
            defaults="Upload History"
          />
        </span>
        <Badge variant="secondary">{entries.length}</Badge>
      </div>

      {isExpanded &&
        (entries.length === 0 ? (
          <p className="text-muted-foreground border-t p-4 text-center text-sm">
            <Trans
              i18nKey="purchase-orders:detail.uploadHistory.empty"
              defaults="No upload history yet."
            />
          </p>
        ) : (
          <div className="overflow-x-auto border-t">
            <table
              className="w-full text-sm"
              data-test="po-upload-history-table"
            >
              <thead>
                <tr className="border-b">
                  <th className="text-foreground w-20 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide">
                    <Trans
                      i18nKey="purchase-orders:detail.uploadHistory.columns.revision"
                      defaults="Rev"
                    />
                  </th>
                  <th className="text-foreground w-44 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide">
                    <Trans
                      i18nKey="purchase-orders:detail.uploadHistory.columns.date"
                      defaults="Date"
                    />
                  </th>
                  <th className="text-foreground w-40 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide">
                    <Trans
                      i18nKey="purchase-orders:detail.uploadHistory.columns.user"
                      defaults="User"
                    />
                  </th>
                  <th className="text-foreground px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide">
                    <Trans
                      i18nKey="purchase-orders:detail.uploadHistory.columns.file"
                      defaults="File"
                    />
                  </th>
                  <th className="text-foreground px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide">
                    <Trans
                      i18nKey="purchase-orders:detail.uploadHistory.columns.summary"
                      defaults="Summary"
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b last:border-b-0"
                    data-test="po-upload-history-row"
                    data-revision={entry.revision_number}
                  >
                    <td className="w-20 px-4 py-2 font-mono text-xs">
                      {entry.revision_number}
                    </td>
                    <td className="w-44 px-4 py-2 text-sm">
                      {formatDate(entry.uploaded_at)}
                    </td>
                    <td className="text-muted-foreground w-40 px-4 py-2 text-sm">
                      {entry.uploaded_by_name ??
                        entry.uploaded_by_email ??
                        'System'}
                    </td>
                    <td className="px-4 py-2 text-sm">
                      {entry.raw_file_name ?? '—'}
                    </td>
                    <td className="px-4 py-2 text-sm">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
