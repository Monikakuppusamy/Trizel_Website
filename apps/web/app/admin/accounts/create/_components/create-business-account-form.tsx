'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import * as React from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { fetchWithCsrf } from '~/lib/csrf';
import { Building2, Package, Mail, User, Copy, CheckCircle2, CreditCard } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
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
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { If } from '@kit/ui/if';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Spinner } from '@kit/ui/spinner';

// Schema for business account creation
const CreateBusinessAccountSchema = z.object({
  accountName: z.string().min(2).max(50),
  accountType: z.enum(['lsp', 'shipper']),
  primaryContactEmail: z.string().email(),
  primaryContactName: z.string().optional(),
  pricingTierId: z.string().uuid().optional(),
});

type FormData = z.infer<typeof CreateBusinessAccountSchema>;

interface PricingTier {
  id: string;
  display_name: string;
  tier_name: string;
  monthly_price: number;
  annual_price: number;
  features: string[];
}

export function CreateBusinessAccountForm() {
  const [isSubmitting, startTransition] = useTransition();
  const [createdAccount, setCreatedAccount] = useState<{
    accountId: string;
    accountSlug: string;
    invitationUrl: string;
    contactEmail: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [pricingTiers, setPricingTiers] = useState<PricingTier[]>([]);
  const [loadingTiers, setLoadingTiers] = useState(false);
  const router = useRouter();

  const form = useForm<FormData>({
    resolver: zodResolver(CreateBusinessAccountSchema),
    defaultValues: {
      accountName: '',
      accountType: 'shipper',
      primaryContactEmail: '',
      primaryContactName: '',
      pricingTierId: '',
    },
  });

  const accountType = form.watch('accountType');

  // Fetch pricing tiers when account type changes
  React.useEffect(() => {
    if (accountType) {
      setLoadingTiers(true);
      fetch(`/api/admin/pricing-tiers?accountType=${accountType}`)
        .then(res => res.json())
        .then(data => {
          setPricingTiers(data);
          // Clear selected pricing tier when account type changes
          form.setValue('pricingTierId', '');
        })
        .catch(error => {
          console.error('Failed to fetch pricing tiers:', error);
          toast.error('Failed to load pricing plans');
        })
        .finally(() => setLoadingTiers(false));
    }
  }, [accountType, form]);

  const onSubmit = (data: FormData) => {
    startTransition(async () => {
      try {
        const response = await fetchWithCsrf('/api/admin/accounts/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });

        if (!response.ok) {
          throw new Error('Failed to create account');
        }

        const result = await response.json();
        setCreatedAccount(result);
        
        // Email is already sent by the create endpoint
        // Show success message
        toast.success('Account created and invitation email sent successfully!');
      } catch (error) {
        toast.error('Failed to create account. Please try again.');
        console.error('Error creating account:', error);
      }
    });
  };

  const copyInvitationUrl = async () => {
    if (!createdAccount) return;
    
    const fullUrl = `${window.location.origin}${createdAccount.invitationUrl}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
    toast.success('Invitation URL copied to clipboard');
  };

  if (createdAccount) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-green-500" />
            Account Created Successfully
          </CardTitle>
          <CardDescription>
            The business account has been created. Share the invitation link with the primary contact.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
            <p className="text-sm">
              <strong>Account Slug:</strong> {createdAccount.accountSlug}
            </p>
            <p className="text-sm">
              <strong>Contact Email:</strong> {createdAccount.contactEmail}
            </p>
          </div>
          
          <div className="space-y-2">
            <p className="text-sm font-medium">Invitation URL:</p>
            <div className="flex gap-2">
              <Input
                value={`${window.location.origin}${createdAccount.invitationUrl}`}
                readOnly
                className="font-mono text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={copyInvitationUrl}
              >
                {copiedUrl ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 mr-1" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 mr-1" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>

          <Alert>
            <AlertDescription>
              Send this invitation link to <strong>{createdAccount.contactEmail}</strong>. 
              They will use it to create their account and claim ownership of the business.
              The invitation expires in 30 days.
            </AlertDescription>
          </Alert>

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setCreatedAccount(null);
                form.reset();
              }}
            >
              Create Another Account
            </Button>
            <Button onClick={() => router.push('/admin/accounts')}>
              Back to Accounts
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Create Business Account</CardTitle>
            <CardDescription>
              Create a new LSP or Shipper account and invite the primary contact
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Account Type Selection */}
            <FormField
              control={form.control}
              name="accountType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Account Type</FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      className="grid grid-cols-2 gap-4"
                    >
                      <label htmlFor="shipper" className="cursor-pointer">
                        <Card className={`border-2 transition-colors ${
                          field.value === 'shipper' ? 'border-primary' : ''
                        }`}>
                          <CardHeader className="space-y-1 pb-3">
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="shipper" id="shipper" />
                              <Package className="h-5 w-5" />
                              <CardTitle className="text-base">Shipper Account</CardTitle>
                            </div>
                          </CardHeader>
                          <CardContent>
                            <CardDescription className="text-sm">
                              For companies that need to ship goods
                            </CardDescription>
                          </CardContent>
                        </Card>
                      </label>

                      <label htmlFor="lsp" className="cursor-pointer">
                        <Card className={`border-2 transition-colors ${
                          field.value === 'lsp' ? 'border-primary' : ''
                        }`}>
                          <CardHeader className="space-y-1 pb-3">
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="lsp" id="lsp" />
                              <Building2 className="h-5 w-5" />
                              <CardTitle className="text-base">LSP Account</CardTitle>
                            </div>
                          </CardHeader>
                          <CardContent>
                            <CardDescription className="text-sm">
                              For logistics service providers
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

            {/* Company Name */}
            <FormField
              control={form.control}
              name="accountName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Company Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={
                        form.watch('accountType') === 'lsp'
                          ? 'ABC Logistics Inc.'
                          : 'XYZ Manufacturing Co.'
                      }
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    The official business name
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Pricing Tier Selection */}
            <FormField
              control={form.control}
              name="pricingTierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Pricing Plan (Optional)</FormLabel>
                  <Select
                    disabled={loadingTiers || pricingTiers.length === 0}
                    onValueChange={field.onChange}
                    value={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={
                          loadingTiers 
                            ? "Loading pricing plans..." 
                            : pricingTiers.length === 0 
                              ? "No pricing plans available" 
                              : "Select a pricing plan"
                        } />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {pricingTiers.map((tier) => (
                        <SelectItem key={tier.id} value={tier.id}>
                          <div className="flex items-center justify-between w-full">
                            <span>{tier.display_name}</span>
                            <span className="text-sm text-muted-foreground ml-2">
                              ${tier.monthly_price.toLocaleString()}/mo
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    Select a pricing plan to pre-assign to this account. If not selected, they can choose during onboarding.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Primary Contact Email */}
            <FormField
              control={form.control}
              name="primaryContactEmail"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Primary Contact Email</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        type="email"
                        placeholder="contact@company.com"
                        className="pl-10"
                        {...field}
                      />
                    </div>
                  </FormControl>
                  <FormDescription>
                    This person will receive the invitation to claim account ownership
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Primary Contact Name (Optional) */}
            <FormField
              control={form.control}
              name="primaryContactName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Primary Contact Name (Optional)</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="John Doe"
                        className="pl-10"
                        {...field}
                      />
                    </div>
                  </FormControl>
                  <FormDescription>
                    The name of the person who will manage this account
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push('/admin/accounts')}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating Account...' : 'Create Account & Send Invitation'}
          </Button>
        </div>
      </form>
    </Form>
  );
}