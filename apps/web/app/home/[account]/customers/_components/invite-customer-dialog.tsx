'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Building2, Mail, UserPlus } from 'lucide-react';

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
import { Alert, AlertDescription } from '@kit/ui/alert';

import { inviteCustomerAction } from '../_lib/server/customer-actions';

const InviteCustomerSchema = z.object({
  customer_email: z.string().email('Please enter a valid email address'),
  customer_name: z.string().min(2, 'Customer name must be at least 2 characters'),
  invitation_message: z.string().optional(),
});

type InviteCustomerFormData = z.infer<typeof InviteCustomerSchema>;

interface InviteCustomerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountSlug: string;
}

export function InviteCustomerDialog({
  open,
  onOpenChange,
  accountSlug,
}: InviteCustomerDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<InviteCustomerFormData>({
    resolver: zodResolver(InviteCustomerSchema),
    defaultValues: {
      customer_email: '',
      customer_name: '',
      invitation_message: '',
    },
  });

  const onSubmit = (data: InviteCustomerFormData) => {
    startTransition(async () => {
      try {
        // First create the customer invitation record
        const customerInviteResult = await inviteCustomerAction({
          accountSlug,
          email: data.customer_email,
          customerName: data.customer_name,
          message: data.invitation_message,
        });
        
        if ('error' in customerInviteResult) {
          toast.error(customerInviteResult.error);
          return;
        }

        // inviteCustomerAction also creates the team invitation for the /join flow, so there is
        // nothing more to send from here.

        toast.success('Customer invitation sent successfully', {
          description: 'The customer will receive an email invitation to access your LSP portal.',
        });
        
        form.reset();
        onOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error('Failed to send invitation');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus className="h-5 w-5" />
                Invite Customer
              </DialogTitle>
              <DialogDescription>
                Invite a shipper customer to access your LSP portal. They&apos;ll be able to view
                rate cards and track their shipments.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <Alert className="border-muted">
                <Building2 className="h-4 w-4" />
                <AlertDescription>
                  <strong className="text-foreground">What happens next:</strong>
                  <ol className="list-decimal list-inside mt-2 space-y-1 text-sm">
                    <li>Customer receives a team invitation email</li>
                    <li>They sign up or sign in with their shipper account</li>
                    <li>They&apos;re automatically added as a customer member</li>
                    <li>They can view your published rate cards and analytics</li>
                  </ol>
                </AlertDescription>
              </Alert>

              <FormField
                control={form.control}
                name="customer_email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2">
                      <Mail className="h-4 w-4" />
                      Customer Email
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="customer@shipping-company.com"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      The email address of the shipper contact person
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="customer_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2">
                      <Building2 className="h-4 w-4" />
                      Customer Company Name
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="XYZ Shipping Corp."
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      The company name of the shipper customer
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
                    <FormLabel>Personal Message (Optional)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Welcome to our LSP portal! We're excited to partner with you. You'll have access to our competitive rates and real-time tracking..."
                        className="resize-none"
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Add a personal message to your invitation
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
                    Sending Invitation...
                  </>
                ) : (
                  <>
                    <Mail className="mr-2 h-4 w-4" />
                    Send Invitation
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}