'use client';

import { useState, useTransition } from 'react';

import { isRedirectError } from 'next/dist/client/components/redirect-error';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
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
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { If } from '@kit/ui/if';
import { Input } from '@kit/ui/input';
import { Trans } from '@kit/ui/trans';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Building2, Package } from 'lucide-react';

import { CreateTeamWithTypeSchema } from '../schema/create-team-with-type.schema';
import { createTeamAccountWithTypeAction } from '../server/actions/create-team-account-with-type-server-actions';

export function CreateTeamAccountDialogEnhanced(
  props: React.PropsWithChildren<{
    isOpen: boolean;
    setIsOpen: (isOpen: boolean) => void;
  }>,
) {
  return (
    <Dialog open={props.isOpen} onOpenChange={props.setIsOpen}>
      <DialogContent
        className="max-w-2xl"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            <Trans i18nKey={'teams:createAccountModalHeading'} />
          </DialogTitle>

          <DialogDescription>
            <Trans i18nKey={'teams:createAccountModalDescription'} />
          </DialogDescription>
        </DialogHeader>

        <CreateAccountForm onClose={() => props.setIsOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CreateAccountForm(props: { onClose: () => void }) {
  const [error, setError] = useState<boolean>();
  const [pending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof CreateTeamWithTypeSchema>>({
    defaultValues: {
      name: '',
      accountType: 'shipper',
    },
    resolver: zodResolver(CreateTeamWithTypeSchema),
  });

  return (
    <Form {...form}>
      <form
        data-test={'create-account-form'}
        onSubmit={form.handleSubmit((data) => {
          startTransition(async () => {
            try {
              const { error } = await createTeamAccountWithTypeAction(data);

              if (error) {
                setError(true);
              }
            } catch (error) {
              if (!isRedirectError(error)) {
                setError(true);
              }
            }
          });
        })}
      >
        <div className={'flex flex-col space-y-6'}>
          <If condition={error}>
            <CreateAccountErrorAlert />
          </If>

          {/* Account Type Selection */}
          <FormField
            name={'accountType'}
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  <Trans i18nKey={'teams:accountTypeLabel'} />
                </FormLabel>
                <FormControl>
                  <RadioGroup
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                    className="grid grid-cols-2 gap-4"
                  >
                    <label htmlFor="shipper" className="cursor-pointer">
                      <Card className={`border-2 transition-colors ${field.value === 'shipper' ? 'border-primary' : ''}`}>
                        <CardHeader className="space-y-1 pb-3">
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="shipper" id="shipper" />
                            <Package className="h-5 w-5" />
                            <CardTitle className="text-base">
                              <Trans i18nKey={'teams:shipperAccountType'} />
                            </CardTitle>
                          </div>
                        </CardHeader>
                        <CardContent>
                          <CardDescription className="text-sm">
                            <Trans i18nKey={'teams:shipperAccountDescription'} />
                          </CardDescription>
                        </CardContent>
                      </Card>
                    </label>

                    <label htmlFor="lsp" className="cursor-pointer">
                      <Card className={`border-2 transition-colors ${field.value === 'lsp' ? 'border-primary' : ''}`}>
                        <CardHeader className="space-y-1 pb-3">
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="lsp" id="lsp" />
                            <Building2 className="h-5 w-5" />
                            <CardTitle className="text-base">
                              <Trans i18nKey={'teams:lspAccountType'} />
                            </CardTitle>
                          </div>
                        </CardHeader>
                        <CardContent>
                          <CardDescription className="text-sm">
                            <Trans i18nKey={'teams:lspAccountDescription'} />
                          </CardDescription>
                        </CardContent>
                      </Card>
                    </label>
                  </RadioGroup>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Account Name */}
          <FormField
            name={'name'}
            render={({ field }) => {
              const accountType = form.watch('accountType');
              const placeholder = accountType === 'lsp' 
                ? 'ABC Logistics Inc.' 
                : 'XYZ Manufacturing Co.';
              
              return (
                <FormItem>
                  <FormLabel>
                    <Trans 
                      i18nKey={accountType === 'lsp' ? 'teams:lspNameLabel' : 'teams:shipperNameLabel'} 
                    />
                  </FormLabel>

                  <FormControl>
                    <Input
                      data-test={'create-account-name-input'}
                      required
                      minLength={2}
                      maxLength={50}
                      placeholder={placeholder}
                      {...field}
                    />
                  </FormControl>

                  <FormDescription>
                    <Trans 
                      i18nKey={accountType === 'lsp' ? 'teams:lspNameDescription' : 'teams:shipperNameDescription'} 
                    />
                  </FormDescription>

                  <FormMessage />
                </FormItem>
              );
            }}
          />

          <div className={'flex justify-end space-x-2'}>
            <Button
              variant={'outline'}
              type={'button'}
              disabled={pending}
              onClick={props.onClose}
            >
              <Trans i18nKey={'common:cancel'} />
            </Button>

            <Button data-test={'confirm-create-account-button'} disabled={pending}>
              {pending ? (
                <Trans i18nKey={'teams:creatingAccount'} />
              ) : (
                <Trans i18nKey={'teams:createAccountSubmitLabel'} />
              )}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  );
}

function CreateAccountErrorAlert() {
  return (
    <Alert variant={'destructive'}>
      <AlertTitle>
        <Trans i18nKey={'teams:createAccountErrorHeading'} />
      </AlertTitle>

      <AlertDescription>
        <Trans i18nKey={'teams:createAccountErrorMessage'} />
      </AlertDescription>
    </Alert>
  );
}