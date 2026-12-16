'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { 
  Building2, 
  Check, 
  ChevronRight, 
  FileText, 
  MapPin,
  Users,
  DollarSign,
  Package,
  AlertCircle
} from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Checkbox } from '@kit/ui/checkbox';
import { Spinner } from '@kit/ui/spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Progress } from '@kit/ui/progress';

import { completeVendorOnboardingAction } from '../_lib/server/vendor-onboarding-actions';

// Vendor onboarding form schema
const VendorOnboardingSchema = z.object({
  // Company Information
  company_name: z.string().min(2, 'Company name must be at least 2 characters'),
  company_registration_number: z.string().optional(),
  tax_id: z.string().optional(),
  
  // Contact Information
  primary_contact_name: z.string().min(2, 'Contact name is required'),
  primary_contact_email: z.string().email('Valid email required'),
  primary_contact_phone: z.string().min(10, 'Valid phone number required'),
  website: z.string().url().optional().or(z.literal('')),
  
  // Business Address
  address_line1: z.string().min(5, 'Address is required'),
  address_line2: z.string().optional(),
  city: z.string().min(2, 'City is required'),
  state_province: z.string().min(2, 'State/Province is required'),
  postal_code: z.string().min(3, 'Postal code is required'),
  country: z.string().min(2, 'Country is required'),
  
  // Services Offered
  service_types: z.array(z.string()).min(1, 'Select at least one service type'),
  coverage_regions: z.array(z.string()).min(1, 'Select at least one region'),
  
  // Additional Information
  company_description: z.string().optional(),
  certifications: z.string().optional(),
  
  // Terms
  accept_terms: z.boolean().refine((val) => val === true, {
    message: 'You must accept the terms and conditions',
  }),
});

type FormData = z.infer<typeof VendorOnboardingSchema>;

interface VendorOnboardingFormProps {
  invitation: any;
}

const SERVICE_TYPES = [
  { value: 'ocean_freight', label: 'Ocean Freight' },
  { value: 'air_freight', label: 'Air Freight' },
  { value: 'road_transport', label: 'Road Transport' },
  { value: 'rail_freight', label: 'Rail Freight' },
  { value: 'warehousing', label: 'Warehousing' },
  { value: 'customs_clearance', label: 'Customs Clearance' },
  { value: 'last_mile', label: 'Last Mile Delivery' },
  { value: 'freight_forwarding', label: 'Freight Forwarding' },
];

const COVERAGE_REGIONS = [
  { value: 'north_america', label: 'North America' },
  { value: 'south_america', label: 'South America' },
  { value: 'europe', label: 'Europe' },
  { value: 'asia_pacific', label: 'Asia Pacific' },
  { value: 'middle_east', label: 'Middle East' },
  { value: 'africa', label: 'Africa' },
  { value: 'oceania', label: 'Oceania' },
];

export function VendorOnboardingForm({ invitation }: VendorOnboardingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [currentStep, setCurrentStep] = useState(1);
  const totalSteps = 4;

  const form = useForm<FormData>({
    resolver: zodResolver(VendorOnboardingSchema),
    defaultValues: {
      primary_contact_email: invitation.vendor_email || '',
      company_name: invitation.vendor_name || '',
      service_types: [],
      coverage_regions: [],
      accept_terms: false,
    },
  });

  const onSubmit = (data: FormData) => {
    startTransition(async () => {
      try {
        const result = await completeVendorOnboardingAction({
          ...data,
          invitation_token: invitation.invitation_token,
        });

        if (result.success) {
          toast.success('Vendor registration completed successfully!');
          router.push(result.redirect || '/home');
        } else {
          toast.error(result.error || 'Failed to complete registration');
        }
      } catch (error) {
        console.error('Error submitting vendor onboarding:', error);
        toast.error('Failed to complete registration. Please try again.');
      }
    });
  };

  const nextStep = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1);
    }
  };

  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return <CompanyInformationStep form={form} />;
      case 2:
        return <ContactInformationStep form={form} />;
      case 3:
        return <ServicesOfferedStep form={form} />;
      case 4:
        return <ReviewAndConfirmStep form={form} invitation={invitation} />;
      default:
        return null;
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold">Vendor Registration</h1>
          <p className="text-muted-foreground">
            Complete your registration to start working with {invitation.shipper_account.name}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>Step {currentStep} of {totalSteps}</span>
            <span>{Math.round((currentStep / totalSteps) * 100)}% Complete</span>
          </div>
          <Progress value={(currentStep / totalSteps) * 100} className="h-2" />
        </div>

        {/* Invitation Info */}
        <Alert>
          <Building2 className="h-4 w-4" />
          <AlertDescription>
            You&apos;ve been invited by <strong>{invitation.shipper_account.name}</strong> to join as a vendor partner.
            {invitation.invitation_message && (
              <p className="mt-2 text-sm">{invitation.invitation_message}</p>
            )}
          </AlertDescription>
        </Alert>

        {/* Step Content */}
        <Card>
          <CardContent className="pt-6">
            {renderStepContent()}
          </CardContent>
        </Card>

        {/* Navigation Buttons */}
        <div className="flex justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={prevStep}
            disabled={currentStep === 1 || isPending}
          >
            Previous
          </Button>

          {currentStep < totalSteps ? (
            <Button type="button" onClick={nextStep}>
              Next
              <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Completing Registration...
                </>
              ) : (
                <>
                  <Check className="mr-2 h-4 w-4" />
                  Complete Registration
                </>
              )}
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
}

// Step 1: Company Information
function CompanyInformationStep({ form }: { form: any }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold mb-4">Company Information</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Provide your company&apos;s basic information
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          control={form.control}
          name="company_name"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Company Name *</FormLabel>
              <FormControl>
                <Input placeholder="ABC Logistics Inc." {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="company_registration_number"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Registration Number</FormLabel>
              <FormControl>
                <Input placeholder="12345678" {...field} />
              </FormControl>
              <FormDescription>Business registration number</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="tax_id"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Tax ID / VAT Number</FormLabel>
              <FormControl>
                <Input placeholder="XX-XXXXXXX" {...field} />
              </FormControl>
              <FormDescription>For invoicing purposes</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="company_description"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Company Description</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Brief description of your company and services..."
                  className="min-h-[100px]"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </div>
  );
}

// Step 2: Contact Information
function ContactInformationStep({ form }: { form: any }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold mb-4">Contact Information</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Primary contact and business address details
        </p>
      </div>

      <div className="space-y-6">
        {/* Primary Contact */}
        <div>
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <Users className="h-4 w-4" />
            Primary Contact
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              control={form.control}
              name="primary_contact_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Full Name *</FormLabel>
                  <FormControl>
                    <Input placeholder="John Doe" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="primary_contact_email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email *</FormLabel>
                  <FormControl>
                    <Input type="email" placeholder="john@example.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="primary_contact_phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone *</FormLabel>
                  <FormControl>
                    <Input placeholder="+1 234 567 8900" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="website"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Website</FormLabel>
                  <FormControl>
                    <Input placeholder="https://example.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        <Separator />

        {/* Business Address */}
        <div>
          <h3 className="font-medium mb-4 flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            Business Address
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              control={form.control}
              name="address_line1"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Address Line 1 *</FormLabel>
                  <FormControl>
                    <Input placeholder="123 Main Street" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="address_line2"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Address Line 2</FormLabel>
                  <FormControl>
                    <Input placeholder="Suite 100" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="city"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>City *</FormLabel>
                  <FormControl>
                    <Input placeholder="New York" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="state_province"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>State/Province *</FormLabel>
                  <FormControl>
                    <Input placeholder="NY" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="postal_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Postal Code *</FormLabel>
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
                  <FormLabel>Country *</FormLabel>
                  <FormControl>
                    <Input placeholder="United States" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// Step 3: Services Offered
function ServicesOfferedStep({ form }: { form: any }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold mb-4">Services & Coverage</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Select the services you offer and regions you cover
        </p>
      </div>

      <FormField
        control={form.control}
        name="service_types"
        render={() => (
          <FormItem>
            <FormLabel className="text-base">Services Offered *</FormLabel>
            <FormDescription>
              Select all services your company provides
            </FormDescription>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              {SERVICE_TYPES.map((service) => (
                <FormField
                  key={service.value}
                  control={form.control}
                  name="service_types"
                  render={({ field }) => {
                    return (
                      <FormItem
                        key={service.value}
                        className="flex flex-row items-start space-x-3 space-y-0"
                      >
                        <FormControl>
                          <Checkbox
                            checked={field.value?.includes(service.value)}
                            onCheckedChange={(checked) => {
                              return checked
                                ? field.onChange([...field.value, service.value])
                                : field.onChange(
                                    field.value?.filter(
                                      (value: string) => value !== service.value
                                    )
                                  );
                            }}
                          />
                        </FormControl>
                        <FormLabel className="font-normal cursor-pointer">
                          {service.label}
                        </FormLabel>
                      </FormItem>
                    );
                  }}
                />
              ))}
            </div>
            <FormMessage />
          </FormItem>
        )}
      />

      <Separator />

      <FormField
        control={form.control}
        name="coverage_regions"
        render={() => (
          <FormItem>
            <FormLabel className="text-base">Coverage Regions *</FormLabel>
            <FormDescription>
              Select all regions where you operate
            </FormDescription>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              {COVERAGE_REGIONS.map((region) => (
                <FormField
                  key={region.value}
                  control={form.control}
                  name="coverage_regions"
                  render={({ field }) => {
                    return (
                      <FormItem
                        key={region.value}
                        className="flex flex-row items-start space-x-3 space-y-0"
                      >
                        <FormControl>
                          <Checkbox
                            checked={field.value?.includes(region.value)}
                            onCheckedChange={(checked) => {
                              return checked
                                ? field.onChange([...field.value, region.value])
                                : field.onChange(
                                    field.value?.filter(
                                      (value: string) => value !== region.value
                                    )
                                  );
                            }}
                          />
                        </FormControl>
                        <FormLabel className="font-normal cursor-pointer">
                          {region.label}
                        </FormLabel>
                      </FormItem>
                    );
                  }}
                />
              ))}
            </div>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="certifications"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Certifications & Accreditations</FormLabel>
            <FormControl>
              <Textarea
                placeholder="List any relevant certifications (e.g., ISO 9001, C-TPAT, AEO)..."
                className="min-h-[80px]"
                {...field}
              />
            </FormControl>
            <FormDescription>
              Optional: Industry certifications and compliance standards
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}

// Step 4: Review and Confirm
function ReviewAndConfirmStep({ form, invitation }: { form: any; invitation: any }) {
  const values = form.watch();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold mb-4">Review & Confirm</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Please review your information before submitting
        </p>
      </div>

      {/* Summary Cards */}
      <div className="space-y-4">
        {/* Company Info Summary */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Company Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Company Name:</span>
              <span className="font-medium">{values.company_name}</span>
            </div>
            {values.company_registration_number && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Registration #:</span>
                <span className="font-medium">{values.company_registration_number}</span>
              </div>
            )}
            {values.tax_id && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax ID:</span>
                <span className="font-medium">{values.tax_id}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Contact Info Summary */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4" />
              Contact Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Contact:</span>
              <span className="font-medium">{values.primary_contact_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Email:</span>
              <span className="font-medium">{values.primary_contact_email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Phone:</span>
              <span className="font-medium">{values.primary_contact_phone}</span>
            </div>
          </CardContent>
        </Card>

        {/* Services Summary */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4" />
              Services & Coverage
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <span className="text-muted-foreground">Services:</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {values.service_types?.map((service: string) => (
                  <Badge key={service} variant="secondary" className="text-xs">
                    {SERVICE_TYPES.find(s => s.value === service)?.label}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <span className="text-muted-foreground">Regions:</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {values.coverage_regions?.map((region: string) => (
                  <Badge key={region} variant="outline" className="text-xs">
                    {COVERAGE_REGIONS.find(r => r.value === region)?.label}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Separator />

      {/* Terms and Conditions */}
      <FormField
        control={form.control}
        name="accept_terms"
        render={({ field }) => (
          <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4 bg-muted/50">
            <FormControl>
              <Checkbox
                checked={field.value}
                onCheckedChange={field.onChange}
              />
            </FormControl>
            <div className="space-y-1 leading-none">
              <FormLabel className="cursor-pointer">
                I accept the terms and conditions *
              </FormLabel>
              <FormDescription>
                By registering, you agree to our{' '}
                <a href="/terms" target="_blank" className="text-primary underline">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" className="text-primary underline">
                  Privacy Policy
                </a>
                . You also agree to maintain accurate rate cards and provide quality service to {invitation.shipper_account.name}.
              </FormDescription>
              <FormMessage />
            </div>
          </FormItem>
        )}
      />

      {/* Partnership Note */}
      <Alert>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          Upon successful registration, you&apos;ll be able to:
          <ul className="list-disc list-inside mt-2 space-y-1">
            <li>Submit rate cards for approval</li>
            <li>Receive shipment requests</li>
            <li>Track performance metrics</li>
            <li>Manage your relationship with {invitation.shipper_account.name}</li>
          </ul>
        </AlertDescription>
      </Alert>
    </div>
  );
}