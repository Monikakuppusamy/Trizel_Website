'use client';

import { useState, useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Check, CreditCard, FileText, Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Badge } from '@kit/ui/badge';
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
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Separator } from '@kit/ui/separator';
import { toast } from '@kit/ui/sonner';
import { Textarea } from '@kit/ui/textarea';

import { formatCurrency } from '~/lib/utils/format';

import { createShipperAccountAction } from '../_lib/server/server-actions';

const CreateShipperAccountSchema = z.object({
  companyName: z.string().min(2, 'Company name must be at least 2 characters'),
  companyDescription: z
    .string()
    .min(10, 'Please provide a brief description of your company'),
  businessRegistrationNumber: z
    .string()
    .min(1, 'Business registration number is required'),
  taxId: z.string().min(1, 'Tax ID is required'),
  contactPhone: z.string().min(10, 'Please provide a valid phone number'),
  addressLine1: z.string().min(1, 'Street address is required'),
  addressLine2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(1, 'State/Province is required'),
  postalCode: z.string().min(1, 'Postal code is required'),
  country: z.string().min(1, 'Country is required'),
  selectedTierId: z.string().min(1, 'Please select a pricing plan'),
  billingCycle: z.enum(['monthly', 'annual']),
});

type CreateShipperAccountFormData = z.infer<typeof CreateShipperAccountSchema>;

interface PricingTier {
  id: string;
  display_name: string;
  monthly_price: number;
  annual_price: number;
  included_users: number;
  included_monthly_invoices: number;
  included_lsp_connections: number;
  features: Record<string, any>;
  is_popular: boolean;
}

interface UpgradeToShipperFormProps {
  pricingTiers: PricingTier[];
  userId: string;
  userEmail: string;
}

export function UpgradeToShipperForm({
  pricingTiers,
  userId,
  userEmail,
}: UpgradeToShipperFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [currentStep, setCurrentStep] = useState(1);

  const form = useForm<CreateShipperAccountFormData>({
    resolver: zodResolver(CreateShipperAccountSchema),
    defaultValues: {
      companyName: '',
      companyDescription: '',
      businessRegistrationNumber: '',
      taxId: '',
      contactPhone: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      postalCode: '',
      country: '',
      selectedTierId: '',
      billingCycle: 'monthly',
    },
  });

  const selectedTierId = form.watch('selectedTierId');
  const billingCycle = form.watch('billingCycle');
  const selectedTier = pricingTiers.find((tier) => tier.id === selectedTierId);

  const onSubmit = (data: CreateShipperAccountFormData) => {
    console.log('Form submitted with data:', data);

    startTransition(async () => {
      try {
        console.log('Calling createShipperAccountAction...');
        const result = await createShipperAccountAction({
          ...data,
          userId,
          userEmail,
        });

        console.log('Action result:', result);

        if (result.success) {
          toast.success('Application submitted successfully!');
          router.push(`/home/upgrade-to-shipper/${result.applicationId}`);
        } else {
          toast.error(result.error || 'Failed to submit application');
        }
      } catch (error) {
        console.error('Form submission error:', error);
        toast.error('An unexpected error occurred. Please try again.');
      }
    });
  };

  const steps = [
    { number: 1, title: 'Company Information', icon: Building2 },
    { number: 2, title: 'Business Details', icon: FileText },
    { number: 3, title: 'Choose Plan', icon: CreditCard },
  ];

  const isStepValid = (step: number) => {
    switch (step) {
      case 1:
        return (
          form.getValues('companyName') && form.getValues('companyDescription')
        );
      case 2:
        return (
          form.getValues('businessRegistrationNumber') &&
          form.getValues('taxId') &&
          form.getValues('contactPhone') &&
          form.getValues('addressLine1') &&
          form.getValues('city') &&
          form.getValues('state') &&
          form.getValues('postalCode') &&
          form.getValues('country')
        );
      case 3: {
        const tierId = form.getValues('selectedTierId');
        console.log('Step 3 validation - selectedTierId:', tierId);
        return !!tierId;
      }
      default:
        return false;
    }
  };

  return (
    <div className="space-y-8">
      {/* Progress Steps */}
      <div className="mb-8 flex justify-between">
        {steps.map((step) => (
          <div key={step.number} className="flex items-center">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                currentStep >= step.number
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-muted'
              }`}
            >
              <step.icon className="h-5 w-5" />
            </div>
            <div className="ml-3">
              <p
                className={`text-sm font-medium ${
                  currentStep >= step.number
                    ? 'text-foreground'
                    : 'text-muted-foreground'
                }`}
              >
                {step.title}
              </p>
            </div>
            {step.number < steps.length && (
              <div
                className={`ml-4 h-0.5 w-16 ${
                  currentStep > step.number ? 'bg-primary' : 'bg-muted'
                }`}
              />
            )}
          </div>
        ))}
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          {/* Step 1: Company Information */}
          <div style={{ display: currentStep === 1 ? 'block' : 'none' }}>
            <Card>
              <CardHeader>
                <CardTitle>Company Information</CardTitle>
                <CardDescription>Tell us about your company</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control}
                  name="companyName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Name</FormLabel>
                      <FormControl>
                        <Input placeholder="ACME Corporation" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="companyDescription"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Description</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Brief description of your business and shipping needs..."
                          rows={4}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        This helps us understand your business better
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    disabled={!isStepValid(1)}
                  >
                    Next: Business Details
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Step 2: Business Details */}
          <div style={{ display: currentStep === 2 ? 'block' : 'none' }}>
            <Card>
              <CardHeader>
                <CardTitle>Business Details</CardTitle>
                <CardDescription>
                  We need these details for verification and compliance
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="businessRegistrationNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Business Registration Number</FormLabel>
                        <FormControl>
                          <Input placeholder="123456789" {...field} />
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
                          <Input placeholder="XX123456789" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="contactPhone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Business Phone Number</FormLabel>
                      <FormControl>
                        <Input placeholder="+1 (555) 123-4567" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="space-y-4">
                  <FormField
                    control={form.control}
                    name="addressLine1"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Street Address</FormLabel>
                        <FormControl>
                          <Input placeholder="123 Business St" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="addressLine2"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Address Line 2 (Optional)</FormLabel>
                        <FormControl>
                          <Input placeholder="Suite 100" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="city"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>City</FormLabel>
                          <FormControl>
                            <Input placeholder="New York" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="state"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>State/Province</FormLabel>
                          <FormControl>
                            <Input placeholder="NY" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="postalCode"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Postal Code</FormLabel>
                          <FormControl>
                            <Input placeholder="10001" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="country"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Country</FormLabel>
                          <FormControl>
                            <Input placeholder="United States" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                <div className="flex justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCurrentStep(1)}
                  >
                    Back
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setCurrentStep(3)}
                    disabled={!isStepValid(2)}
                  >
                    Next: Choose Plan
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Step 3: Choose Plan */}
          <div style={{ display: currentStep === 3 ? 'block' : 'none' }}>
            <Card>
              <CardHeader>
                <CardTitle>Choose Your Plan</CardTitle>
                <CardDescription>
                  Select the plan that best fits your business needs
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <FormField
                  control={form.control}
                  name="billingCycle"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Billing Cycle</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          className="flex gap-4"
                        >
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="monthly" id="monthly" />
                            <label htmlFor="monthly" className="cursor-pointer">
                              Monthly
                            </label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="annual" id="annual" />
                            <label htmlFor="annual" className="cursor-pointer">
                              Annual{' '}
                              <Badge variant="secondary" className="ml-2">
                                Save 15%
                              </Badge>
                            </label>
                          </div>
                        </RadioGroup>
                      </FormControl>
                    </FormItem>
                  )}
                />

                <Separator />

                <FormField
                  control={form.control}
                  name="selectedTierId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Select Plan</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          className="mx-auto grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2"
                        >
                          {pricingTiers.map((tier) => (
                            <label
                              key={tier.id}
                              htmlFor={tier.id}
                              className="cursor-pointer"
                            >
                              <Card
                                className={`relative transition-all ${
                                  field.value === tier.id
                                    ? 'border-primary shadow-lg'
                                    : 'hover:border-muted-foreground/50'
                                }`}
                              >
                                <RadioGroupItem
                                  value={tier.id}
                                  id={tier.id}
                                  className="absolute top-4 right-4"
                                />
                                {tier.is_popular && (
                                  <Badge className="absolute top-4 left-4">
                                    Most Popular
                                  </Badge>
                                )}
                                <CardHeader className="pt-8">
                                  <CardTitle className="text-lg">
                                    {tier.display_name}
                                  </CardTitle>
                                  <div className="mt-2">
                                    <span className="text-2xl font-bold">
                                      {formatCurrency(
                                        billingCycle === 'annual'
                                          ? tier.annual_price / 12
                                          : tier.monthly_price,
                                      )}
                                    </span>
                                    <span className="text-muted-foreground">
                                      /month
                                    </span>
                                  </div>
                                  {billingCycle === 'annual' && (
                                    <p className="text-muted-foreground text-sm">
                                      {formatCurrency(tier.annual_price)} billed
                                      annually
                                    </p>
                                  )}
                                </CardHeader>
                                <CardContent>
                                  <ul className="space-y-2 text-sm">
                                    <li className="flex items-center">
                                      <Check className="mr-2 h-4 w-4 text-green-500" />
                                      {tier.included_users} users
                                    </li>
                                    <li className="flex items-center">
                                      <Check className="mr-2 h-4 w-4 text-green-500" />
                                      {tier.included_monthly_invoices.toLocaleString()}{' '}
                                      invoices/month
                                    </li>
                                    <li className="flex items-center">
                                      <Check className="mr-2 h-4 w-4 text-green-500" />
                                      {tier.included_lsp_connections} LSP
                                      connections
                                    </li>
                                  </ul>
                                </CardContent>
                              </Card>
                            </label>
                          ))}
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {selectedTier && (
                  <Card className="bg-muted/50">
                    <CardHeader>
                      <CardTitle className="text-lg">
                        Selected Plan Summary
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        <div className="flex justify-between">
                          <span>Plan:</span>
                          <span className="font-medium">
                            {selectedTier.display_name}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Billing:</span>
                          <span className="font-medium">
                            {billingCycle === 'annual' ? 'Annual' : 'Monthly'}
                          </span>
                        </div>
                        <Separator className="my-2" />
                        <div className="flex justify-between text-lg font-medium">
                          <span>Total:</span>
                          <span>
                            {formatCurrency(
                              billingCycle === 'annual'
                                ? selectedTier.annual_price
                                : selectedTier.monthly_price,
                            )}
                            {billingCycle === 'annual' ? '/year' : '/month'}
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Enterprise Contact */}
                <Card className="border-dashed">
                  <CardContent className="pt-6">
                    <div className="space-y-2 text-center">
                      <p className="text-muted-foreground text-sm">
                        Need more resources or custom features?
                      </p>
                      <Button variant="link" asChild>
                        <Link href="/contact">
                          Contact sales for Enterprise plans
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCurrentStep(2)}
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={!isStepValid(3) || isPending}
                    onClick={async (e) => {
                      console.log('Submit button clicked');
                      console.log('Form values:', form.getValues());
                      console.log('Form errors:', form.formState.errors);

                      // Validate all fields
                      const isValid = await form.trigger();
                      console.log('Form validation result:', isValid);

                      if (!isValid) {
                        console.log(
                          'Validation errors:',
                          form.formState.errors,
                        );
                      }
                    }}
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Submitting Application...
                      </>
                    ) : (
                      'Submit Application'
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </form>
      </Form>
    </div>
  );
}
