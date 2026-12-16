'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { 
  CheckCircle, 
  XCircle, 
  Clock, 
  FileQuestion,
  ChevronDown,
  MoreVertical 
} from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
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
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Trans } from '@kit/ui/trans';

const ReviewSchema = z.object({
  notes: z.string().min(1, 'Please provide review notes'),
  rejectionReason: z.string().optional(),
});

interface ApplicationActionDropdownProps {
  application: any;
  type: 'shipper' | 'lsp';
}

export function ApplicationActionDropdown({ application, type }: ApplicationActionDropdownProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showReviewDialog, setShowReviewDialog] = useState(false);
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject' | null>(null);

  const form = useForm<z.infer<typeof ReviewSchema>>({
    resolver: zodResolver(ReviewSchema),
    defaultValues: {
      notes: '',
      rejectionReason: '',
    },
  });

  const status = type === 'shipper' ? application.application_status : application.status;
  const canReview = ['submitted', 'documents_pending', 'under_review'].includes(status);

  const handleAction = (action: 'approve' | 'reject') => {
    setReviewAction(action);
    setShowReviewDialog(true);
  };

  const handleStatusChange = (newStatus: 'under_review' | 'documents_pending') => {
    startTransition(async () => {
      try {
        const { reviewApplicationAction } = await import('../../../_lib/server/application-actions');
        
        const result = await reviewApplicationAction({
          applicationType: type,
          applicationId: application.id,
          status: newStatus,
          reviewNotes: `Status changed to ${newStatus.replace('_', ' ')}`,
        });

        // TRZ-528: already decided elsewhere (a second reviewer or a stale tab).
        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success(`Application marked as ${newStatus.replace('_', ' ')}`);
        router.refresh();
      } catch (error) {
        toast.error('Failed to update application status');
      }
    });
  };

  const onSubmit = (data: z.infer<typeof ReviewSchema>) => {
    if (!reviewAction) return;

    startTransition(async () => {
      try {
        const { reviewApplicationAction } = await import('../../../_lib/server/application-actions');
        
        const status = reviewAction === 'approve' ? 'approved' : 'rejected';

        // TRZ-528: the notes stay internal; only the rejection reason is sent to the applicant.
        const result = await reviewApplicationAction({
          applicationType: type,
          applicationId: application.id,
          status,
          reviewNotes: data.notes,
          rejectionReason: reviewAction === 'reject' ? data.rejectionReason : undefined,
        });

        // TRZ-528: already decided elsewhere, or the account could not be created. The dialog stays open with the reason.
        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success(
          reviewAction === 'approve' 
            ? 'Application approved successfully' 
            : 'Application rejected'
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
        
        setShowReviewDialog(false);
        router.push('/admin/account-applications');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to review application');
      }
    });
  };

  if (!canReview) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="default" disabled={isPending}>
            Take Action
            <ChevronDown className="ml-2 h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>Application Actions</DropdownMenuLabel>
          <DropdownMenuSeparator />
          
          {status === 'submitted' && (
            <DropdownMenuItem onClick={() => handleStatusChange('under_review')}>
              <Clock className="mr-2 h-4 w-4" />
              Mark as Under Review
            </DropdownMenuItem>
          )}
          
          <DropdownMenuItem onClick={() => handleStatusChange('documents_pending')}>
            <FileQuestion className="mr-2 h-4 w-4" />
            Request Documents
          </DropdownMenuItem>
          
          <DropdownMenuSeparator />
          
          <DropdownMenuItem 
            onClick={() => handleAction('approve')}
            className="text-green-600 focus:text-green-600"
          >
            <CheckCircle className="mr-2 h-4 w-4" />
            Approve Application
          </DropdownMenuItem>
          
          <DropdownMenuItem 
            onClick={() => handleAction('reject')}
            className="text-red-600 focus:text-red-600"
          >
            <XCircle className="mr-2 h-4 w-4" />
            Reject Application
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={showReviewDialog} onOpenChange={setShowReviewDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>
              {reviewAction === 'approve' ? 'Approve Application' : 'Reject Application'}
            </DialogTitle>
            <DialogDescription>
              {reviewAction === 'approve' 
                ? 'Approving this application will create the account and notify the applicant.'
                : 'Please provide a reason for rejecting this application.'}
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Review Notes</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Add your review notes..."
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      These notes will be recorded with the review
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {reviewAction === 'reject' && (
                <FormField
                  control={form.control}
                  name="rejectionReason"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Rejection Reason</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Explain why the application is being rejected..."
                          rows={3}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        This will be sent to the applicant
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
                  onClick={() => setShowReviewDialog(false)}
                  disabled={isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={reviewAction === 'approve' ? 'default' : 'destructive'}
                  disabled={isPending}
                >
                  {isPending ? (
                    <>
                      <Spinner className="mr-2 h-4 w-4" />
                      Processing...
                    </>
                  ) : (
                    <>
                      {reviewAction === 'approve' ? (
                        <>
                          <CheckCircle className="mr-2 h-4 w-4" />
                          Approve Application
                        </>
                      ) : (
                        <>
                          <XCircle className="mr-2 h-4 w-4" />
                          Reject Application
                        </>
                      )}
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}