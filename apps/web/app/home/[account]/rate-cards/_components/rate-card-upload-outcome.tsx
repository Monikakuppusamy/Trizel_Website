'use client';

import { useState, useTransition } from 'react';

import { AlertTriangle, ArrowRight, CheckCircle2, Info, RotateCw, XCircle } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';

import { resumeRateCardUploadAction } from '../_lib/server/fast-upload-actions';
import type { UploadOutcome } from '../_lib/server/rate-card-upload-run';

/**
 * TRZ-356 · what an upload built, card by card. Shown after an upload that did not build every card, that raised
 * notices, or that stopped before it finished; a Resume button builds the cards that were not built.
 */
export function RateCardUploadOutcome({
  outcome: initialOutcome,
  stopped,
  onContinue,
  onUploadAnother,
}: {
  outcome: UploadOutcome | null;
  /** An upload that stopped before it returned an outcome: its id and the message to show. */
  stopped?: { uploadId: string; message: string } | null;
  onContinue: () => void;
  onUploadAnother: () => void;
}) {
  const [outcome, setOutcome] = useState(initialOutcome);
  const [stoppedState, setStoppedState] = useState(stopped ?? null);
  const [isResuming, startResume] = useTransition();

  const uploadId = outcome?.uploadId ?? stoppedState?.uploadId ?? null;
  const canResume = Boolean(uploadId) && (!outcome || outcome.status !== 'completed');

  const resume = () => {
    if (!uploadId) return;
    startResume(async () => {
      const result = await resumeRateCardUploadAction({ uploadId });
      if (result.success) {
        setOutcome(result.outcome);
        setStoppedState(null);
        if (result.outcome.status === 'completed') toast.success(`All ${result.outcome.total} rate cards are built.`);
        else toast.warning(`${result.outcome.failed} of ${result.outcome.total} rate cards could not be built.`);
      } else {
        toast.error(result.message);
      }
    });
  };

  const failedItems = outcome?.items.filter((i) => i.status !== 'succeeded') ?? [];
  const tone =
    !outcome ? 'stopped' : outcome.status === 'completed' ? 'done' : outcome.status === 'failed' ? 'failed' : 'partial';

  return (
    <div className="space-y-4" data-test="rate-card-upload-outcome" data-status={outcome?.status ?? 'stopped'}>
      <Alert variant={tone === 'done' ? 'default' : 'destructive'}>
        {tone === 'done' ? <CheckCircle2 className="h-5 w-5" /> : tone === 'failed' ? <XCircle className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
        <AlertTitle>
          {tone === 'stopped' && 'The upload stopped before it finished'}
          {tone === 'done' && `All ${outcome!.total} rate cards are built`}
          {tone === 'partial' && `${outcome!.succeeded} of ${outcome!.total} rate cards are built`}
          {tone === 'failed' && `None of the ${outcome!.total} rate cards could be built`}
        </AlertTitle>
        <AlertDescription className="mt-1">
          {tone === 'stopped' && stoppedState?.message}
          {(tone === 'partial' || tone === 'failed') &&
            'The file and every card are saved. Resume builds the cards that were not built; nothing is built twice.'}
        </AlertDescription>
      </Alert>

      {failedItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cards not built</CardTitle>
            <CardDescription>Each card&apos;s last error. Fix the data and upload again, or resume to retry.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="max-h-80 space-y-2 overflow-y-auto text-sm" data-test="rate-card-upload-failed-cards">
              {failedItems.map((item) => (
                <li key={item.index} className="border-l-2 border-destructive pl-3">
                  <span className="font-medium">{item.name}</span>
                  {item.error ? <span className="text-muted-foreground"> · {item.error}</span> : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {outcome && outcome.warnings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Info className="h-4 w-4" /> Notices
            </CardTitle>
            <CardDescription>
              Duplicate charge lines summed and other notices from the built cards. Please confirm the totals.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {outcome.warnings.map((message, idx) => (
                <div key={idx} className="border-l-2 border-blue-400 py-2 pl-3 text-sm" data-test={`upload-notice-${idx}`}>
                  {message}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onUploadAnother} data-test="upload-notices-stay">
          Upload another file
        </Button>
        {canResume && (
          <Button variant="outline" onClick={resume} disabled={isResuming} data-test="rate-card-upload-resume">
            <RotateCw className={`mr-2 h-4 w-4 ${isResuming ? 'animate-spin' : ''}`} />
            {isResuming ? 'Resuming…' : 'Resume'}
          </Button>
        )}
        <Button onClick={onContinue} data-test="upload-notices-continue">
          Continue to Rate Cards
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
