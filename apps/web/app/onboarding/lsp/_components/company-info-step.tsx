'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ChevronRight, Info } from 'lucide-react';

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Spinner } from '@kit/ui/spinner';
import { Alert, AlertDescription } from '@kit/ui/alert';

const CompanyInfoSchema = z.object({
  legal_name: z.string().min(2, 'Legal name must be at least 2 characters'),
  trading_name: z.string().optional(),
  tax_id: z.string().min(5, 'Tax ID is required'),
  date_established: z.string().optional(),
  website_url: z.string().url('Please enter a valid URL').optional().or(z.literal('')),
  company_size: z.enum(['small', 'medium', 'large', 'enterprise']),
  company_description: z.string().optional(),
  // Contact fields
  primary_contact_name: z.string().min(2, 'Contact name is required'),
  primary_contact_email: z.string().email('Please enter a valid email'),
  primary_contact_phone: z.string().min(10, 'Please enter a valid phone number'),
  // Address fields
  address_line_1: z.string().min(5, 'Street address is required'),
  address_line_2: z.string().optional(),
  city: z.string().min(2, 'City is required'),
  state_province: z.string().min(2, 'State/Province is required'),
  postal_code: z.string().min(3, 'Postal code is required'),
  country: z.string().min(2, 'Country is required'),
});

type CompanyInfoData = z.infer<typeof CompanyInfoSchema>;

interface CompanyInfoStepProps {
  initialData: any;
  onComplete: (data: CompanyInfoData) => void;
  isLoading: boolean;
}

export function CompanyInfoStep({
  initialData,
  onComplete,
  isLoading
}: CompanyInfoStepProps) {
  const form = useForm<CompanyInfoData>({
    resolver: zodResolver(CompanyInfoSchema),
    defaultValues: {
      legal_name: initialData?.legal_name || '',
      trading_name: initialData?.trading_name || '',
      tax_id: initialData?.tax_id || '',
      date_established: initialData?.date_established || '',
      website_url: initialData?.website_url || '',
      company_size: initialData?.company_size || 'medium',
      company_description: initialData?.company_description || '',
      // Contact fields
      primary_contact_name: initialData?.primary_contact_name || '',
      primary_contact_email: initialData?.primary_contact_email || '',
      primary_contact_phone: initialData?.primary_contact_phone || '',
      // Address fields
      address_line_1: initialData?.address_line_1 || '',
      address_line_2: initialData?.address_line_2 || '',
      city: initialData?.city || '',
      state_province: initialData?.state_province || '',
      postal_code: initialData?.postal_code || '',
      country: initialData?.country || '',
    },
  });

  const onSubmit = (data: CompanyInfoData) => {
    onComplete(data);
  };

  // Check if vendor data was pre-filled
  const hasVendorData = initialData?._vendor_data;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {hasVendorData && (
          <Alert className="mb-6 border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30">
            <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <AlertDescription>
              <strong>Pre-filled from vendor profile</strong>
              <p className="text-sm mt-1">
                We&apos;ve pre-filled some information from your vendor profile. Please review and update as needed.
              </p>
            </AlertDescription>
          </Alert>
        )}
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FormField
            control={form.control}
            name="legal_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Legal Company Name *</FormLabel>
                <FormControl>
                  <Input 
                    placeholder="ABC Logistics Pty Ltd" 
                    {...field} 
                    disabled={isLoading}
                  />
                </FormControl>
                <FormDescription>
                  Your registered company name
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="trading_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Trading Name</FormLabel>
                <FormControl>
                  <Input 
                    placeholder="ABC Logistics" 
                    {...field} 
                    disabled={isLoading}
                  />
                </FormControl>
                <FormDescription>
                  If different from legal name
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="tax_id"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Tax ID / ABN *</FormLabel>
                <FormControl>
                  <Input 
                    placeholder="12 345 678 901" 
                    {...field} 
                    disabled={isLoading}
                  />
                </FormControl>
                <FormDescription>
                  Your tax identification number
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="date_established"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Date Established</FormLabel>
                <FormControl>
                  <Input 
                    type="date" 
                    {...field} 
                    disabled={isLoading}
                  />
                </FormControl>
                <FormDescription>
                  When was your company founded?
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="website_url"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Website</FormLabel>
                <FormControl>
                  <Input 
                    placeholder="https://www.example.com" 
                    {...field} 
                    disabled={isLoading}
                  />
                </FormControl>
                <FormDescription>
                  Your company website (optional)
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="company_size"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Company Size *</FormLabel>
                <Select 
                  onValueChange={field.onChange} 
                  defaultValue={field.value}
                  disabled={isLoading}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select company size" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="small">Small (1-50 employees)</SelectItem>
                    <SelectItem value="medium">Medium (51-200 employees)</SelectItem>
                    <SelectItem value="large">Large (201-1000 employees)</SelectItem>
                    <SelectItem value="enterprise">Enterprise (1000+ employees)</SelectItem>
                  </SelectContent>
                </Select>
                <FormDescription>
                  Your current company size
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {/* Company Description */}
        <FormField
          control={form.control}
          name="company_description"
          render={({ field }) => (
            <FormItem className="col-span-full">
              <FormLabel>Company Description</FormLabel>
              <FormControl>
                <textarea 
                  placeholder="Brief description of your company and services" 
                  className="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  {...field} 
                  disabled={isLoading}
                />
              </FormControl>
              <FormDescription>
                Describe your company and the services you offer
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Contact Information Section */}
        <div className="col-span-full">
          <h3 className="text-lg font-semibold mb-4">Primary Contact Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <FormField
              control={form.control}
              name="primary_contact_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contact Name *</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="John Doe" 
                      {...field} 
                      disabled={isLoading}
                    />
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
                  <FormLabel>Contact Email *</FormLabel>
                  <FormControl>
                    <Input 
                      type="email"
                      placeholder="john@example.com" 
                      {...field} 
                      disabled={isLoading}
                    />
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
                  <FormLabel>Contact Phone *</FormLabel>
                  <FormControl>
                    <Input 
                      type="tel"
                      placeholder="+1 234 567 8900" 
                      {...field} 
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        {/* Address Section */}
        <div className="col-span-full">
          <h3 className="text-lg font-semibold mb-4">Company Address</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormField
              control={form.control}
              name="address_line_1"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Street Address *</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="123 Main Street" 
                      {...field} 
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="address_line_2"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Address Line 2</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="Suite 100" 
                      {...field} 
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormDescription>
                    Apartment, suite, unit, etc. (optional)
                  </FormDescription>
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
                    <Input 
                      placeholder="New York" 
                      {...field} 
                      disabled={isLoading}
                    />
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
                    <Input 
                      placeholder="NY" 
                      {...field} 
                      disabled={isLoading}
                    />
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
                  <FormLabel>Postal/ZIP Code *</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="10001" 
                      {...field} 
                      disabled={isLoading}
                    />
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
                    <Input 
                      placeholder="United States" 
                      {...field} 
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormDescription>
                    Country or region
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={isLoading}>
            {isLoading ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Saving...
              </>
            ) : (
              <>
                Continue
                <ChevronRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}