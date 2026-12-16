'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Lock, AlertCircle } from 'lucide-react';
import { updateBankingDetailsAction } from '../_lib/server/lsp-profile-actions';

const BankingDetailsSchema = z.object({
  payment_terms: z.string(),
  preferred_currency: z.string(),
  banking_details: z.object({
    bank_name: z.string().optional(),
    account_number: z.string().optional(),
    routing_number: z.string().optional(),
    swift_code: z.string().optional(),
    iban: z.string().optional(),
  }).optional(),
});

type BankingDetailsFormData = z.infer<typeof BankingDetailsSchema>;

interface BankingDetailsFormProps {
  profile: any;
}

const paymentTermsOptions = [
  'Net 15',
  'Net 30',
  'Net 45',
  'Net 60',
  'Net 90',
  'Due on Receipt',
  'Payment in Advance',
  '2/10 Net 30',
];

const currencies = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'JPY', 'CNY', 'INR'];

export function BankingDetailsForm({ profile }: BankingDetailsFormProps) {
  const [isPending, startTransition] = useTransition();
  const [showBankingDetails, setShowBankingDetails] = useState(false);
  
  const form = useForm<BankingDetailsFormData>({
    resolver: zodResolver(BankingDetailsSchema),
    defaultValues: {
      payment_terms: profile?.payment_terms || 'Net 30',
      preferred_currency: profile?.preferred_currency || 'USD',
      banking_details: profile?.banking_details || {
        bank_name: '',
        account_number: '',
        routing_number: '',
        swift_code: '',
        iban: '',
      },
    },
  });

  const onSubmit = (data: BankingDetailsFormData) => {
    startTransition(async () => {
      try {
        await updateBankingDetailsAction(data);
        toast.success('Banking details updated successfully');
        setShowBankingDetails(false); // Hide sensitive fields after save
      } catch (error) {
        toast.error('Failed to update banking details');
      }
    });
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Payment Terms</CardTitle>
          <CardDescription>
            Default payment terms and currency preferences
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="payment_terms">Default Payment Terms</Label>
              <Select
                value={form.watch('payment_terms')}
                onValueChange={(value) => form.setValue('payment_terms', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select payment terms" />
                </SelectTrigger>
                <SelectContent>
                  {paymentTermsOptions.map((term) => (
                    <SelectItem key={term} value={term}>{term}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="preferred_currency">Preferred Currency</Label>
              <Select
                value={form.watch('preferred_currency')}
                onValueChange={(value) => form.setValue('preferred_currency', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select currency" />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((currency) => (
                    <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5" />
            Banking Information
          </CardTitle>
          <CardDescription>
            Secure banking details for payments
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Banking information is encrypted and stored securely. Only authorized personnel can view this information.
            </AlertDescription>
          </Alert>

          {!showBankingDetails ? (
            <div className="text-center py-8">
              <Lock className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <p className="text-muted-foreground mb-4">
                Banking details are hidden for security
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowBankingDetails(true)}
              >
                Show Banking Details
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="bank_name">Bank Name</Label>
                  <Input
                    id="bank_name"
                    value={form.watch('banking_details.bank_name') || ''}
                    onChange={(e) => form.setValue('banking_details.bank_name', e.target.value)}
                    placeholder="Bank of America"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="account_number">Account Number</Label>
                  <Input
                    id="account_number"
                    type="password"
                    value={form.watch('banking_details.account_number') || ''}
                    onChange={(e) => form.setValue('banking_details.account_number', e.target.value)}
                    placeholder="••••••••••"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="routing_number">Routing Number (US)</Label>
                  <Input
                    id="routing_number"
                    value={form.watch('banking_details.routing_number') || ''}
                    onChange={(e) => form.setValue('banking_details.routing_number', e.target.value)}
                    placeholder="123456789"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="swift_code">SWIFT/BIC Code</Label>
                  <Input
                    id="swift_code"
                    value={form.watch('banking_details.swift_code') || ''}
                    onChange={(e) => form.setValue('banking_details.swift_code', e.target.value)}
                    placeholder="BOFAUS3N"
                  />
                </div>

                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="iban">IBAN (International)</Label>
                  <Input
                    id="iban"
                    value={form.watch('banking_details.iban') || ''}
                    onChange={(e) => form.setValue('banking_details.iban', e.target.value)}
                    placeholder="GB00 XXXX 0000 0000 0000 00"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowBankingDetails(false)}
                >
                  Hide Banking Details
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner className="mr-2 h-4 w-4" />}
          Save Changes
        </Button>
      </div>
    </form>
  );
}