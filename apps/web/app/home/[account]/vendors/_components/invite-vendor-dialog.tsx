'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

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
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

import { inviteVendorAction } from '../_lib/server/vendor-actions';

const InviteVendorSchema = z.object({
  vendor_email: z.string().email('Please enter a valid email address'),
  vendor_name: z.string().min(2, 'Vendor name must be at least 2 characters'),
  invitation_message: z.string().optional(),
});

type InviteVendorFormData = z.infer<typeof InviteVendorSchema>;

interface InviteVendorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
}

export function InviteVendorDialog({
  open,
  onOpenChange,
  accountId,
}: InviteVendorDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<InviteVendorFormData>({
    resolver: zodResolver(InviteVendorSchema),
    defaultValues: {
      vendor_email: '',
      vendor_name: '',
      invitation_message: '',
    },
  });

  const onSubmit = (data: InviteVendorFormData) => {
    startTransition(async () => {
      try {
        const result = await inviteVendorAction({
          ...data,
          shipper_account_id: accountId,
        });

        if (result.success) {
          toast.success('Vendor invitation sent successfully');
          form.reset();
          onOpenChange(false);
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to send invitation');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Invite Vendor</DialogTitle>
              <DialogDescription>
                Send an invitation to an LSP to become your vendor. They will receive an email
                with instructions to set up their account and submit rate cards.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <FormField
                control={form.control}
                name="vendor_email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Vendor Email</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="vendor@example.com"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      The email address of the LSP you want to invite
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="vendor_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Vendor Name</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="ABC Logistics Inc."
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      The company name of the vendor
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="invitation_message"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Message (Optional)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Add a personal message to your invitation..."
                        className="resize-none"
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      A personal message to include in the invitation email
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <>
                    <Spinner className="mr-2 h-4 w-4" />
                    Sending...
                  </>
                ) : (
                  'Send Invitation'
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}