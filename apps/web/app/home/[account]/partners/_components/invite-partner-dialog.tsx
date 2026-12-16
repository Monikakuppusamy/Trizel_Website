'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { fetchWithCsrf } from '~/lib/csrf';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Slider } from '@kit/ui/slider';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

const InvitePartnerSchema = z.object({
  partnerEmail: z.string().email('Please enter a valid email address'),
  partnerName: z.string().min(2, 'Company name must be at least 2 characters'),
  invitationMessage: z.string().optional(),
  initialMarkup: z.number().min(0).max(100).default(15),
});

type InvitePartnerForm = z.infer<typeof InvitePartnerSchema>;

interface InvitePartnerDialogProps {
  children: React.ReactNode;
  accountId: string;
}

export function InvitePartnerDialog({ 
  children, 
  accountId 
}: InvitePartnerDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const form = useForm<InvitePartnerForm>({
    resolver: zodResolver(InvitePartnerSchema) as any,
    defaultValues: {
      partnerEmail: '',
      partnerName: '',
      invitationMessage: '',
      initialMarkup: 15,
    },
  });

  const onSubmit = (data: InvitePartnerForm) => {
    startTransition(async () => {
      try {
        const response = await fetchWithCsrf(`/api/team-accounts/${accountId}/partners/invite`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: data.partnerEmail,
            name: data.partnerName,
            message: data.invitationMessage,
            markup: data.initialMarkup,
          }),
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || 'Failed to send invitation');
        }

        toast.success('Invitation sent!', {
          description: `An invitation has been sent to ${data.partnerEmail}`,
        });

        form.reset();
        setOpen(false);
        router.refresh();
      } catch (error) {
        console.error('Error sending invitation:', error);
        toast.error('Failed to send invitation', {
          description: error instanceof Error ? error.message : 'Please try again',
        });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[525px]">
        <DialogHeader>
          <DialogTitle>Invite Partner LSP</DialogTitle>
          <DialogDescription>
            Invite another LSP to join as your partner. They&apos;ll be able to
            provide services under your brand with your specified markup.
          </DialogDescription>
        </DialogHeader>
        
        <div className="text-sm text-muted-foreground bg-muted/50 rounded-lg p-3">
          An invitation email will be sent to the partner with your partnership terms
          and instructions to accept the invitation.
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit as any)} className="space-y-4">
            <FormField
              control={form.control as any}
              name="partnerEmail"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email Address</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      placeholder="partner@example.com"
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
              control={form.control as any}
              name="partnerName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Company Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="ABC Logistics Ltd."
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    The name of the partner company
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control as any}
              name="initialMarkup"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Initial Markup Percentage</FormLabel>
                  <FormControl>
                    <div className="space-y-3">
                      <Slider
                        min={0}
                        max={100}
                        step={5}
                        value={[field.value]}
                        onValueChange={([value]) => field.onChange(value)}
                        className="w-full"
                      />
                      <div className="flex justify-between text-sm text-muted-foreground">
                        <span>0%</span>
                        <span className="font-medium text-foreground">
                          {field.value}%
                        </span>
                        <span>100%</span>
                      </div>
                    </div>
                  </FormControl>
                  <FormDescription>
                    The markup percentage that will be added to the partner&apos;s rates
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control as any}
              name="invitationMessage"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Invitation Message (Optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="We'd like to partner with you..."
                      className="resize-none"
                      rows={3}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Add a personal message to the invitation
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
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