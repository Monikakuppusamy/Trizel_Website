'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { ShipperApplication, LspApplication } from '../_lib/server/get-account-applications';
import { reviewApplicationAction } from '../_lib/server/application-actions';

const ReviewSchema = z.object({
  action: z.enum(['approve', 'reject', 'request_documents']),
  notes: z.string().min(1, 'Please provide review notes'),
  // TRZ-528: the only text a rejected applicant reads; the notes above stay internal.
  rejectionReason: z.string().max(2000).optional(),
});

interface ReviewApplicationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  application: ShipperApplication | LspApplication;
  type: 'shipper' | 'lsp';
}

export function ReviewApplicationDialog({
  open,
  onOpenChange,
  application,
  type,
}: ReviewApplicationDialogProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  
  const form = useForm<z.infer<typeof ReviewSchema>>({
    resolver: zodResolver(ReviewSchema),
    defaultValues: {
      action: 'approve',
      notes: '',
      rejectionReason: '',
    },
  });

  const action = form.watch('action');

  const onSubmit = (data: z.infer<typeof ReviewSchema>) => {
    startTransition(async () => {
      try {
        const status = 
          data.action === 'approve' ? 'approved' :
          data.action === 'reject' ? 'rejected' :
          'documents_pending';

        const result = await reviewApplicationAction({
          applicationType: type,
          applicationId: application.id,
          status,
          reviewNotes: data.notes,
          rejectionReason: data.action === 'reject' ? data.rejectionReason : undefined,
        });

        // TRZ-528: already decided elsewhere, or the account could not be created. The dialog stays open with the reason.
        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success(
          <Trans 
            i18nKey={`admin:accountApplications.review.${data.action}Success`}
            values={{ company: application.company_name }}
          />
        );

        // TRZ-528: the decision is saved even when the applicant's email fails; say so.
        if (result.email && !result.email.sent) {
          toast.warning(
            <Trans
              i18nKey="admin:accountApplications.review.emailNotSent"
              values={{ reason: result.email.reason }}
            />,
          );
        }

        onOpenChange(false);
        router.refresh();
      } catch (error) {
        console.error('Error reviewing application:', error);
        toast.error(
          <Trans i18nKey="admin:accountApplications.review.error" />
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            <Trans i18nKey="admin:accountApplications.review.title" />
          </DialogTitle>
          <DialogDescription>
            <Trans 
              i18nKey="admin:accountApplications.review.description" 
              values={{ company: application.company_name }}
            />
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="action"
              render={({ field }) => (
                <FormItem className="space-y-3">
                  <FormLabel>
                    <Trans i18nKey="admin:accountApplications.review.action" />
                  </FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      className="flex flex-col space-y-2"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="approve" id="approve" />
                        <label 
                          htmlFor="approve" 
                          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                        >
                          <Trans i18nKey="admin:accountApplications.review.approve" />
                        </label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="request_documents" id="request_documents" />
                        <label 
                          htmlFor="request_documents" 
                          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                        >
                          <Trans i18nKey="admin:accountApplications.review.requestDocuments" />
                        </label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="reject" id="reject" />
                        <label 
                          htmlFor="reject" 
                          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                        >
                          <Trans i18nKey="admin:accountApplications.review.reject" />
                        </label>
                      </div>
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    <Trans i18nKey="admin:accountApplications.review.notes" />
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="Provide details about your decision..."
                      rows={4}
                    />
                  </FormControl>
                  <FormDescription>
                    <Trans i18nKey="admin:accountApplications.review.notesHint" />
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {action === 'reject' && (
              <FormField
                control={form.control}
                name="rejectionReason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="admin:accountApplications.review.rejectionReason" />
                    </FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        placeholder="Explain why the application is being rejected..."
                        rows={3}
                        data-test="review-rejection-reason"
                      />
                    </FormControl>
                    <FormDescription>
                      <Trans i18nKey="admin:accountApplications.review.rejectionReasonHint" />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                <Trans i18nKey="common:cancel" />
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <Trans i18nKey="admin:accountApplications.review.submitting" />
                ) : (
                  <Trans i18nKey="admin:accountApplications.review.submit" />
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}