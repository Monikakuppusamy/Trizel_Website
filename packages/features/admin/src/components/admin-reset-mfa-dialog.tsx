'use client';

import { useState, useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { If } from '@kit/ui/if';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';

import { resetMfaAction } from '../lib/server/admin-server-actions';

const FormSchema = z.object({
  userId: z.string().uuid(),
  confirmation: z.custom<string>((value) => value === 'CONFIRM'),
});

export function AdminResetMfaDialog(
  props: React.PropsWithChildren<{
    userId: string;
  }>,
) {
  const form = useForm({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      userId: props.userId,
      confirmation: '',
    },
  });

  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const onSubmit = form.handleSubmit((data) => {
    setError(null);
    setSuccess(false);

    startTransition(async () => {
      try {
        await resetMfaAction(data);

        setSuccess(true);
        form.reset({ userId: props.userId, confirmation: '' });

        toast.success('MFA factors have been reset');
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));

        toast.error('Failed to reset MFA. Please check the logs.');
      }
    });
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{props.children}</AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reset Multi-Factor Authentication</AlertDialogTitle>

          <AlertDialogDescription>
            This will remove all MFA factors for this user. They will need to
            re-enroll MFA on their next login. Super Admin users will be
            required to set up MFA again before accessing the admin panel.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="relative">
          <Form {...form}>
            <form onSubmit={onSubmit} className="space-y-4">
              <FormField
                control={form.control}
                name="confirmation"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Confirmation</FormLabel>

                    <FormDescription>
                      Type CONFIRM to reset MFA for this user.
                    </FormDescription>

                    <FormControl>
                      <Input
                        placeholder="CONFIRM"
                        {...field}
                        autoComplete="off"
                      />
                    </FormControl>

                    <FormMessage />
                  </FormItem>
                )}
              />

              <If condition={!!error}>
                <Alert variant="destructive">
                  <AlertTitle>Failed to reset MFA</AlertTitle>

                  <AlertDescription>
                    Please check the server logs for more details.
                  </AlertDescription>
                </Alert>
              </If>

              <If condition={success}>
                <Alert>
                  <AlertTitle>MFA reset successfully</AlertTitle>

                  <AlertDescription>
                    The user will need to re-enroll MFA on their next login.
                  </AlertDescription>
                </Alert>
              </If>

              <input type="hidden" name="userId" value={props.userId} />

              <AlertDialogFooter>
                <AlertDialogCancel disabled={isPending}>
                  Cancel
                </AlertDialogCancel>

                <Button
                  type="submit"
                  disabled={isPending}
                  variant="destructive"
                >
                  {isPending ? 'Resetting...' : 'Reset MFA'}
                </Button>
              </AlertDialogFooter>
            </form>
          </Form>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
