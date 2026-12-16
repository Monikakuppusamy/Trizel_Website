'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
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
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { ArrowRight, Building2, CheckCircle2, Info, Zap, Check } from 'lucide-react';
import { Badge } from '@kit/ui/badge';

import { createLSPAccountAction } from '../../(auth)/onboarding/lsp/_lib/server/create-lsp-account-action';

const CreateLSPAccountSchema = z.object({
  name: z.string().min(2, 'Company name must be at least 2 characters'),
});

type CreateLSPAccountFormData = z.infer<typeof CreateLSPAccountSchema>;

interface VendorProfile {
  vendor_account_id: string;
  company_name: string;
  email: string;
  phone: string;
  contact_name: string;
  company_info: {
    registration_number?: string;
    tax_id?: string;
    description?: string;
    certifications?: string;
    website?: string;
  };
  contact_info: any;
  address: any;
  services: any;
  vendor_data: any;
  vendor_code?: string;
  vendor_category?: string;
  tags?: string[];
  notes?: string;
}

interface CreateLSPAccountClientProps {
  vendorProfile: VendorProfile | null;
}

export function CreateLSPAccountClient({ vendorProfile }: CreateLSPAccountClientProps) {
  const [loading, setLoading] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const router = useRouter();

  const form = useForm<CreateLSPAccountFormData>({
    resolver: zodResolver(CreateLSPAccountSchema),
    defaultValues: {
      name: vendorProfile?.company_name || '',
    },
  });

  const onSubmit = async (data: CreateLSPAccountFormData) => {
    setLoading(true);

    try {
      const result = await createLSPAccountAction(data);

      if (result?.error) {
        // Check for specific error messages
        if (result.message === 'You already have an LSP account') {
          toast.error('You already have an LSP account. Redirecting to your dashboard...');
          setTimeout(() => {
            router.push('/home/(user)');
          }, 2000);
        } else {
          toast.error(result.message || 'Failed to create LSP account');
        }
        setLoading(false);
        return;
      }

      // If successful, the action will redirect
      toast.success('LSP account created successfully!');
      
      // Manual redirect as fallback if server redirect doesn't work
      if (result && !result.error) {
        // The server should redirect, but this is a fallback
        router.push('/home/(user)');
      }
    } catch (error: any) {
      // Check if this is a redirect "error" from Next.js
      if (error?.message === 'NEXT_REDIRECT' || error?.digest?.includes('NEXT_REDIRECT')) {
        // This is actually a successful redirect, not an error
        toast.success('LSP account created successfully! Redirecting...');
        setAccountCreated(true);
        
        // Extract the redirect URL and navigate
        const redirectMatch = error?.digest?.match(/push;([^;]+);/);
        if (redirectMatch && redirectMatch[1]) {
          setTimeout(() => {
            router.push(redirectMatch[1]);
          }, 500);
        }
        return;
      }
      
      console.error('Error creating LSP account:', error);
      toast.error('An unexpected error occurred');
      setLoading(false);
    }
  };


  // Show success state if account was created
  if (accountCreated) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white dark:from-gray-900 dark:to-gray-950 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 dark:bg-green-900 rounded-full mb-4">
            <CheckCircle2 className="w-8 h-8 text-green-600 dark:text-green-400" />
          </div>
          <h2 className="text-2xl font-bold mb-2">LSP Account Created!</h2>
          <p className="text-muted-foreground mb-4">Redirecting to complete your profile setup...</p>
          <Spinner className="mx-auto h-6 w-6" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white dark:from-gray-900 dark:to-gray-950">
      <div className="container mx-auto max-w-4xl py-16 px-4">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-100 dark:bg-blue-900 rounded-full mb-4">
            <Building2 className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          </div>
          <h1 className="text-4xl font-bold mb-3">Create Your LSP Account</h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Expand from vendor to full-service logistics provider. Manage shipments, 
            track freight, and grow your business.
          </p>
        </div>

        {/* Benefits Cards */}
        <div className="grid md:grid-cols-3 gap-4 mb-10">
          <Card className="border-2 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
            <CardContent className="pt-6">
              <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900 rounded-lg flex items-center justify-center mb-3">
                <Zap className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <h3 className="font-semibold mb-2">Full Service Operations</h3>
              <p className="text-sm text-muted-foreground">
                Manage end-to-end logistics operations beyond just rate cards
              </p>
            </CardContent>
          </Card>
          
          <Card className="border-2 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
            <CardContent className="pt-6">
              <div className="w-10 h-10 bg-green-100 dark:bg-green-900 rounded-lg flex items-center justify-center mb-3">
                <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400" />
              </div>
              <h3 className="font-semibold mb-2">Keep Your Vendor Data</h3>
              <p className="text-sm text-muted-foreground">
                All your vendor profiles and rate cards transfer automatically
              </p>
            </CardContent>
          </Card>
          
          <Card className="border-2 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
            <CardContent className="pt-6">
              <div className="w-10 h-10 bg-purple-100 dark:bg-purple-900 rounded-lg flex items-center justify-center mb-3">
                <ArrowRight className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              </div>
              <h3 className="font-semibold mb-2">Direct Shipments</h3>
              <p className="text-sm text-muted-foreground">
                Work directly with shippers without intermediaries
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Main Form Card */}
        <Card className="border-2">
          <CardContent className="pt-8 pb-8">
            {vendorProfile && (
              <Alert className="mb-6 border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30">
                <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <AlertDescription>
                  <strong className="block mb-1">We found your vendor profile!</strong>
                  <span className="text-sm">
                    Your company details have been pre-filled. Feel free to update the name if needed.
                  </span>
                </AlertDescription>
              </Alert>
            )}

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Name</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder="Enter your company name"
                          className="h-11"
                        />
                      </FormControl>
                      <FormDescription>
                        Your LSP business name
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {vendorProfile && (
                  <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 space-y-2">
                    <p className="text-sm font-medium text-muted-foreground mb-3">
                      Your vendor profile will be linked:
                    </p>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                      {vendorProfile.vendor_code && (
                        <div>
                          <p className="text-xs text-muted-foreground">Vendor Code</p>
                          <p className="font-medium">{vendorProfile.vendor_code}</p>
                        </div>
                      )}
                      {vendorProfile.email && (
                        <div>
                          <p className="text-xs text-muted-foreground">Email</p>
                          <p className="font-medium truncate">{vendorProfile.email}</p>
                        </div>
                      )}
                      {vendorProfile.phone && (
                        <div>
                          <p className="text-xs text-muted-foreground">Phone</p>
                          <p className="font-medium">{vendorProfile.phone}</p>
                        </div>
                      )}
                      {vendorProfile.vendor_category && (
                        <div>
                          <p className="text-xs text-muted-foreground">Category</p>
                          <Badge variant="secondary" className="mt-1">
                            {vendorProfile.vendor_category}
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex justify-between pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.back()}
                    disabled={loading}
                    size="lg"
                  >
                    Cancel
                  </Button>
                  <Button 
                    type="submit" 
                    disabled={loading}
                    size="lg"
                    className="min-w-[200px]"
                  >
                    {loading ? (
                      <>
                        <Spinner className="mr-2 h-4 w-4" />
                        Creating Account...
                      </>
                    ) : (
                      <>
                        Create LSP Account
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>

        {/* What happens next */}
        <div className="mt-8 text-center text-sm text-muted-foreground">
          <p>After creating your LSP account, you&apos;ll be redirected to complete your LSP profile setup.</p>
        </div>
      </div>
    </div>
  );
}