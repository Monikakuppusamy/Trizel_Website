'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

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
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Trans } from '@kit/ui/trans';

import { completeVendorOnboardingAction } from '../_lib/server/vendor-onboarding-actions';

const VendorOnboardingSchema = z.object({
  companyRegistrationNumber: z.string().min(1, 'Company registration number is required'),
  taxId: z.string().min(1, 'Tax ID is required'),
  primaryContactName: z.string().min(1, 'Primary contact name is required'),
  primaryContactPhone: z.string().min(1, 'Primary contact phone is required'),
  billingAddress: z.string().min(1, 'Billing address is required'),
  operationalCapabilities: z.string().min(1, 'Operational capabilities are required'),
  certifications: z.string().optional(),
  insuranceDetails: z.string().optional(),
});

type VendorOnboardingFormData = z.infer<typeof VendorOnboardingSchema>;

interface VendorOnboardingFormProps {
  vendorInvitation: any;
  userId: string;
  redirectPath: string;
}

export function VendorOnboardingForm({
  vendorInvitation,
  userId,
  redirectPath,
}: VendorOnboardingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<VendorOnboardingFormData>({
    resolver: zodResolver(VendorOnboardingSchema),
    defaultValues: {
      companyRegistrationNumber: '',
      taxId: '',
      primaryContactName: '',
      primaryContactPhone: '',
      billingAddress: '',
      operationalCapabilities: '',
      certifications: '',
      insuranceDetails: '',
    },
  });

  const onSubmit = (data: VendorOnboardingFormData) => {
    startTransition(async () => {
      try {
        const result = await completeVendorOnboardingAction({
          invitationToken: vendorInvitation.invitation_token,
          onboardingData: data,
        });

        if (result.error) {
          toast.error(result.error);
          return;
        }

        toast.success('Vendor onboarding completed successfully!');
        router.push(redirectPath);
      } catch (error) {
        toast.error('Failed to complete onboarding. Please try again.');
      }
    });
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="companyRegistrationNumber"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Company Registration Number</FormLabel>
              <FormControl>
                <Input {...field} placeholder="Enter your company registration number" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="taxId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Tax ID / VAT Number</FormLabel>
              <FormControl>
                <Input {...field} placeholder="Enter your tax ID or VAT number" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="primaryContactName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Primary Contact Name</FormLabel>
              <FormControl>
                <Input {...field} placeholder="Enter primary contact name" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="primaryContactPhone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Primary Contact Phone</FormLabel>
              <FormControl>
                <Input {...field} placeholder="Enter primary contact phone" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="billingAddress"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Billing Address</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder="Enter your complete billing address"
                  rows={3}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="operationalCapabilities"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Operational Capabilities</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder="Describe your operational capabilities (e.g., service areas, fleet size, specializations)"
                  rows={4}
                />
              </FormControl>
              <FormDescription>
                Please describe your company&apos;s operational capabilities, service areas, and specializations
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="certifications"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Certifications (Optional)</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder="List any relevant certifications (e.g., ISO, safety certifications)"
                  rows={3}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="insuranceDetails"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Insurance Details (Optional)</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder="Provide insurance details (e.g., liability coverage, cargo insurance)"
                  rows={3}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex justify-end space-x-4 pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push(redirectPath)}
            disabled={isPending}
          >
            Skip for Now
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Completing...
              </>
            ) : (
              'Complete Onboarding'
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}