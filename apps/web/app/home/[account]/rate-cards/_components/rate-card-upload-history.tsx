'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { RotateCw } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';

import { resumeRateCardUploadAction } from '../_lib/server/fast-upload-actions';
import type { RecentRateCardUpload } from '../_lib/server/rate-card-uploads.loader';

const STATUS_LABEL: Record<RecentRateCardUpload['status'], string> = {
  pending: 'Waiting',
  processing: 'Processing',
  completed: 'Completed',
  partial: 'Partly built',
  failed: 'Failed',
};

/**
 * TRZ-356 · the latest rate-card uploads, with Resume on every one that did not build every card. This is where an
 * upload is found again when the page was closed or the request was cut off before it answered.
 */
export function RateCardUploadHistory({ uploads }: { uploads: RecentRateCardUpload[] }) {
  const router = useRouter();
  const [resuming, setResuming] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (uploads.length === 0) return null;

  const resume = (uploadId: string) => {
    setResuming(uploadId);
    startTransition(async () => {
      const result = await resumeRateCardUploadAction({ uploadId });
      setResuming(null);
      if (result.success) {
        const { outcome } = result;
        if (outcome.status === 'completed') toast.success(`All ${outcome.total} rate cards are built.`);
        else toast.warning(`${outcome.failed} of ${outcome.total} rate cards could not be built.`);
      } else {
        toast.error(result.message);
      }
      router.refresh();
    });
  };

  return (
    <Card className="mt-6" data-test="rate-card-upload-history">
      <CardHeader>
        <CardTitle className="text-base">Recent uploads</CardTitle>
        <CardDescription>Every upload keeps its file and the result of each card. Resume builds the cards that were not built.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {uploads.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-4 py-2" data-test="rate-card-upload-row" data-status={u.status}>
              <div className="min-w-0">
                <div className="truncate font-medium">{u.file_name}</div>
                <div className="text-muted-foreground">
                  {new Date(u.created_at).toLocaleString()} · {u.succeeded_cards} of {u.total_cards} built
                  {u.failed_cards > 0 ? ` · ${u.failed_cards} failed` : ''}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={u.status === 'completed' ? 'secondary' : 'destructive'}>{STATUS_LABEL[u.status]}</Badge>
                {u.status !== 'completed' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={resuming !== null}
                    onClick={() => resume(u.id)}
                    data-test="rate-card-upload-row-resume"
                  >
                    <RotateCw className={`mr-1 h-3 w-3 ${resuming === u.id ? 'animate-spin' : ''}`} />
                    Resume
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
