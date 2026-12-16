'use client';

import { useState, useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { MessageSquarePlus } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Textarea } from '@kit/ui/textarea';

import {
  SEVERITY_LABELS,
  SubmitFeedbackSchema,
  type FeedbackSeverity,
  type SubmitFeedbackInput,
} from '~/home/_lib/schemas/feedback.schema';
import { submitFeedbackAction } from '~/home/_lib/server/feedback-actions';

interface FeedbackButtonProps {
  userName: string;
  userEmail: string;
  accountSlug?: string;
  accountType?: string;
}

export function FeedbackButton({
  userName,
  userEmail,
  accountSlug,
  accountType,
}: FeedbackButtonProps) {
  const [open, setOpen] = useState(false);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [pending, startTransition] = useTransition();

  const form = useForm<SubmitFeedbackInput>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(SubmitFeedbackSchema) as any,
    defaultValues: {
      title: '',
      type: 'bug',
      severity: 'medium' as FeedbackSeverity,
      description: '',
      pageUrl: '',
      accountSlug,
      accountType,
      userName,
      userEmail,
      screenshot: undefined,
    },
  });

  const handleOpen = async () => {
    if (typeof window !== 'undefined') {
      form.setValue('pageUrl', window.location.href);
    }

    setCapturing(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(document.body, {
        scale: 1,
        logging: false,
        useCORS: true,
      });
      const ratio = Math.min(1, 800 / canvas.width);
      const target = document.createElement('canvas');
      target.width = Math.round(canvas.width * ratio);
      target.height = Math.round(canvas.height * ratio);
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.drawImage(canvas, 0, 0, target.width, target.height);
        const dataUrl = target.toDataURL('image/jpeg', 0.5);
        setScreenshot(dataUrl);
        form.setValue('screenshot', dataUrl);
      }
    } catch (e) {
      console.warn('[feedback] screenshot capture failed', e);
      setScreenshot(null);
    } finally {
      setCapturing(false);
      setOpen(true);
    }
  };

  const onSubmit = (values: SubmitFeedbackInput) => {
    startTransition(async () => {
      const result = await submitFeedbackAction(values);
      if (result.success) {
        toast.success('Feedback submitted');
        setOpen(false);
        form.reset();
        setScreenshot(null);
      } else {
        console.error('[feedback] submission failed:', result.error);
        toast.error('Failed to submit feedback. Please try again.');
      }
    });
  };

  return (
    <>
      {/*
        Anchored to the right edge, low on the page rather than floating at
        bottom-right where it used to sit on top of the pagination controls of
        the PO and shipment tables. The bottom offset keeps it clear of both
        those controls and the PO bulk-assign bar (fixed bottom-0, ~60px).
      */}
      <button
        className={
          'fixed bottom-28 right-0 z-50 flex cursor-pointer items-center gap-2 rounded-l-md bg-primary px-2 py-4 text-primary-foreground shadow-lg transition-all duration-200 hover:bg-primary/90 hover:shadow-xl disabled:cursor-default disabled:opacity-60 [writing-mode:vertical-rl]'
        }
        onClick={handleOpen}
        disabled={capturing}
        data-test="feedback-button"
        aria-label="Feedback"
      >
        {capturing ? <Spinner className="h-4 w-4" /> : <MessageSquarePlus size={16} />}
        <span className="text-xs font-medium tracking-wide">Feedback</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Report an Issue</DialogTitle>
            <DialogDescription>
              Tell us what went wrong and we&apos;ll look into it.
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form
              className="flex flex-col gap-y-4"
              onSubmit={form.handleSubmit(onSubmit)}
            >
              <FormField
                name="title"
                control={form.control}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Title</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        maxLength={200}
                        placeholder="Brief summary of the issue"
                        data-test="feedback-title-input"
                        disabled={pending}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  name="type"
                  control={form.control}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Type</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                        disabled={pending}
                      >
                        <FormControl>
                          <SelectTrigger data-test="feedback-type-select">
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="bug">Bug</SelectItem>
                          <SelectItem value="enhancement">Enhancement</SelectItem>
                          <SelectItem value="question">Question</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  name="severity"
                  control={form.control}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Severity</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                        disabled={pending}
                      >
                        <FormControl>
                          <SelectTrigger data-test="feedback-severity-select">
                            <SelectValue placeholder="Select severity" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {(Object.keys(SEVERITY_LABELS) as FeedbackSeverity[]).map((key) => (
                            <SelectItem key={key} value={key}>
                              {SEVERITY_LABELS[key]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                name="description"
                control={form.control}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        maxLength={5000}
                        className="min-h-28"
                        placeholder="Describe the issue..."
                        data-test="feedback-description-input"
                        disabled={pending}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={pending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={pending}
                  data-test="feedback-submit-button"
                >
                  {pending ? (
                    <>
                      <Spinner className="mr-2 h-4 w-4" />
                      Submitting...
                    </>
                  ) : (
                    'Submit'
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}