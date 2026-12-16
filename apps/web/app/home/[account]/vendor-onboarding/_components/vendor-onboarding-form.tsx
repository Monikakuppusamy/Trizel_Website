'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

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
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Checkbox } from '@kit/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import { updateVendorProfile } from '../_actions/update-vendor-profile';
import { LspVendorAlert } from './lsp-vendor-alert';

// Country codes with flags
const COUNTRY_CODES = [
  { code: '+61', country: 'Australia', flag: '🇦🇺', isoCode: 'AU' },
  { code: '+1', country: 'USA', flag: '🇺🇸', isoCode: 'US' },
  { code: '+44', country: 'UK', flag: '🇬🇧', isoCode: 'GB' },
  { code: '+91', country: 'India', flag: '🇮🇳', isoCode: 'IN' },
  { code: '+86', country: 'China', flag: '🇨🇳', isoCode: 'CN' },
  { code: '+81', country: 'Japan', flag: '🇯🇵', isoCode: 'JP' },
  { code: '+82', country: 'South Korea', flag: '🇰🇷', isoCode: 'KR' },
  { code: '+65', country: 'Singapore', flag: '🇸🇬', isoCode: 'SG' },
  { code: '+60', country: 'Malaysia', flag: '🇲🇾', isoCode: 'MY' },
  { code: '+62', country: 'Indonesia', flag: '🇮🇩', isoCode: 'ID' },
  { code: '+63', country: 'Philippines', flag: '🇵🇭', isoCode: 'PH' },
  { code: '+66', country: 'Thailand', flag: '🇹🇭', isoCode: 'TH' },
  { code: '+84', country: 'Vietnam', flag: '🇻🇳', isoCode: 'VN' },
  { code: '+64', country: 'New Zealand', flag: '🇳🇿', isoCode: 'NZ' },
  { code: '+49', country: 'Germany', flag: '🇩🇪', isoCode: 'DE' },
  { code: '+33', country: 'France', flag: '🇫🇷', isoCode: 'FR' },
  { code: '+39', country: 'Italy', flag: '🇮🇹', isoCode: 'IT' },
  { code: '+34', country: 'Spain', flag: '🇪🇸', isoCode: 'ES' },
  { code: '+31', country: 'Netherlands', flag: '🇳🇱', isoCode: 'NL' },
];

// Tax ID types by country (matching tax_identifier_type enum from database)
const TAX_ID_TYPES: Record<string, { type: string; label: string; placeholder: string; description: string }[]> = {
  AU: [
    { type: 'abn', label: 'ABN (Australian Business Number)', placeholder: '12 345 678 901', description: '11-digit ABN' },
    { type: 'acn', label: 'ACN (Australian Company Number)', placeholder: '123 456 789', description: '9-digit ACN' },
    { type: 'gst_au', label: 'GST Registration (AU)', placeholder: '12 345 678 901', description: 'Australian GST registration' },
  ],
  NZ: [
    { type: 'nzbn', label: 'NZBN (NZ Business Number)', placeholder: '9429000000000', description: '13-digit NZBN' },
    { type: 'gst_nz', label: 'GST Number (NZ)', placeholder: '123-456-789', description: 'NZ GST registration' },
  ],
  US: [
    { type: 'ein', label: 'EIN (Employer Identification Number)', placeholder: '12-3456789', description: '9-digit EIN' },
    { type: 'duns', label: 'DUNS Number', placeholder: '123456789', description: '9-digit DUNS' },
  ],
  GB: [
    { type: 'vat_gb', label: 'VAT Number (UK)', placeholder: 'GB123456789', description: 'UK VAT registration' },
    { type: 'eori', label: 'EORI Number', placeholder: 'GB123456789000', description: 'EU/UK customs registration' },
  ],
  IN: [
    { type: 'gstin', label: 'GSTIN (GST Identification Number)', placeholder: '22AAAAA0000A1Z5', description: '15-character GSTIN' },
    { type: 'pan', label: 'PAN (Permanent Account Number)', placeholder: 'AAAAA1234A', description: '10-character PAN' },
  ],
  SG: [
    { type: 'uen', label: 'UEN (Unique Entity Number)', placeholder: '12345678A', description: 'Singapore UEN' },
    { type: 'gst_sg', label: 'GST Registration Number', placeholder: 'M12345678A', description: 'Singapore GST' },
  ],
  // EU countries
  DE: [
    { type: 'vat_eu', label: 'VAT Number (EU)', placeholder: 'DE123456789', description: 'German VAT registration' },
    { type: 'eori', label: 'EORI Number', placeholder: 'DE123456789012345', description: 'EU customs registration' },
  ],
  FR: [
    { type: 'vat_eu', label: 'VAT Number (EU)', placeholder: 'FR12345678901', description: 'French VAT registration' },
    { type: 'eori', label: 'EORI Number', placeholder: 'FR12345678901234', description: 'EU customs registration' },
  ],
  NL: [
    { type: 'vat_eu', label: 'VAT Number (EU)', placeholder: 'NL123456789B01', description: 'Dutch VAT registration' },
    { type: 'eori', label: 'EORI Number', placeholder: 'NL123456789012345', description: 'EU customs registration' },
  ],
  IT: [
    { type: 'vat_eu', label: 'VAT Number (EU)', placeholder: 'IT12345678901', description: 'Italian VAT registration' },
    { type: 'eori', label: 'EORI Number', placeholder: 'IT12345678901234', description: 'EU customs registration' },
  ],
  ES: [
    { type: 'vat_eu', label: 'VAT Number (EU)', placeholder: 'ES12345678A', description: 'Spanish VAT registration' },
    { type: 'eori', label: 'EORI Number', placeholder: 'ES12345678901234', description: 'EU customs registration' },
  ],
  // Default for other countries
  DEFAULT: [
    { type: 'vat_eu', label: 'VAT Number (EU)', placeholder: 'XX123456789', description: 'EU VAT registration' },
    { type: 'tax_id', label: 'Tax ID', placeholder: 'Enter your tax ID', description: 'General tax identification number' },
    { type: 'business_reg', label: 'Business Registration Number', placeholder: 'Enter registration number', description: 'Business registration' },
    { type: 'other', label: 'Other', placeholder: 'Enter your identifier', description: 'Other business identifier' },
  ],
};

// Helper to get ISO country code from country name
function getCountryIsoCode(countryName: string): string {
  const countryMapping: Record<string, string> = {
    'Australia': 'AU',
    'New Zealand': 'NZ',
    'United States': 'US',
    'USA': 'US',
    'United Kingdom': 'GB',
    'UK': 'GB',
    'India': 'IN',
    'Singapore': 'SG',
    'Germany': 'DE',
    'France': 'FR',
    'Netherlands': 'NL',
    'Italy': 'IT',
    'Spain': 'ES',
    'China': 'CN',
    'Japan': 'JP',
    'South Korea': 'KR',
    'Malaysia': 'MY',
    'Indonesia': 'ID',
    'Philippines': 'PH',
    'Thailand': 'TH',
    'Vietnam': 'VN',
  };

  // Try exact match first
  if (countryMapping[countryName]) {
    return countryMapping[countryName];
  }

  // Try case-insensitive match
  const lowerName = countryName.toLowerCase();
  for (const [key, code] of Object.entries(countryMapping)) {
    if (key.toLowerCase() === lowerName) {
      return code;
    }
  }

  return 'DEFAULT';
}

// Get tax ID types for a given country
function getTaxIdTypesForCountry(countryName: string): { type: string; label: string; placeholder: string; description: string }[] {
  const isoCode = getCountryIsoCode(countryName);
  return TAX_ID_TYPES[isoCode] ?? TAX_ID_TYPES.DEFAULT ?? [];
}

// Phone number validation - max 10 digits without country code
const phoneRegex = /^\d{1,10}$/;

const VendorOnboardingSchema = z.object({
  companyName: z.string().min(2, 'Company name must be at least 2 characters').max(100, 'Company name is too long'),
  website: z.string().url('Please enter a valid URL (e.g., https://example.com)').optional().or(z.literal('')),
  contactEmail: z.string().email('Please enter a valid email address'),
  countryCode: z.string().min(1, 'Please select a country code'),
  contactPhone: z.string()
    .regex(phoneRegex, 'Phone number must be 10 digits or less, without spaces or special characters')
    .min(8, 'Phone number must be at least 8 digits')
    .max(10, 'Phone number must be 10 digits or less'),
  address: z.object({
    street: z.string().min(1, 'Street address is required').max(200, 'Street address is too long'),
    city: z.string().min(1, 'City is required').max(100, 'City name is too long'),
    state: z.string().max(100, 'State name is too long').optional(),
    country: z.string().min(1, 'Country is required').max(100, 'Country name is too long'),
    postalCode: z.string().min(1, 'Postal code is required').max(20, 'Postal code is too long'),
  }),
  companyDescription: z.string()
    .min(10, 'Please provide a brief description of your company (at least 10 characters)')
    .max(1000, 'Company description is too long (max 1000 characters)'),
  services: z.array(z.string()).min(1, 'Please select at least one service'),
  operatingRegions: z.array(z.string()).min(1, 'Please select at least one operating region'),
  taxIdType: z.string().optional(),
  taxNumber: z.string().max(50, 'Tax number is too long').optional(),
  termsAccepted: z.boolean().refine((val) => val === true, {
    message: 'You must accept the terms and conditions',
  }),
});

type VendorOnboardingData = z.infer<typeof VendorOnboardingSchema>;

const AVAILABLE_SERVICES = [
  'Air Freight',
  'Sea Freight',
  'Road Transport',
  'Rail Transport',
  'Warehousing',
  'Customs Clearance',
  'Last Mile Delivery',
  'Express Services',
];

const OPERATING_REGIONS = [
  'North America',
  'South America',
  'Europe',
  'Asia Pacific',
  'Middle East',
  'Africa',
  'Australia & Oceania',
];

interface VendorOnboardingFormProps {
  vendorRelationship: any;
  shipperName: string;
  redirectUrl: string;
  isEditMode?: boolean;
}

export function VendorOnboardingForm({ 
  vendorRelationship, 
  shipperName,
  redirectUrl,
  isEditMode = false
}: VendorOnboardingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  
  // Parse existing phone number if available
  const existingPhone = vendorRelationship.primary_contact_phone || '';
  let defaultCountryCode = '+61'; // Default to Australia
  let defaultPhoneNumber = '';
  
  if (existingPhone) {
    // Check if phone starts with a country code
    const countryCodeMatch = COUNTRY_CODES.find(cc => existingPhone.startsWith(cc.code));
    if (countryCodeMatch) {
      defaultCountryCode = countryCodeMatch.code;
      defaultPhoneNumber = existingPhone.substring(countryCodeMatch.code.length).trim();
    } else {
      defaultPhoneNumber = existingPhone;
    }
  }

  // Determine default tax ID type based on country
  const defaultCountry = vendorRelationship.vendor_data?.address?.country || 'Australia';
  const defaultTaxIdTypes = getTaxIdTypesForCountry(defaultCountry);
  const defaultTaxIdType = vendorRelationship.vendor_tax_id_type ||
                           vendorRelationship.vendor_data?.tax_id_type ||
                           (defaultTaxIdTypes.length > 0 ? defaultTaxIdTypes[0]?.type : '');

  const form = useForm<VendorOnboardingData>({
    resolver: zodResolver(VendorOnboardingSchema),
    defaultValues: {
      companyName: vendorRelationship.vendor_name || '',
      website: vendorRelationship.vendor_data?.website || '',
      contactEmail: vendorRelationship.primary_contact_email || '',
      countryCode: defaultCountryCode,
      contactPhone: defaultPhoneNumber,
      address: {
        street: vendorRelationship.vendor_data?.address?.street || '',
        city: vendorRelationship.vendor_data?.address?.city || '',
        state: vendorRelationship.vendor_data?.address?.state || '',
        country: defaultCountry,
        postalCode: vendorRelationship.vendor_data?.address?.postal_code || '',
      },
      companyDescription: vendorRelationship.vendor_data?.company_description || '',
      services: vendorRelationship.vendor_data?.services || [],
      operatingRegions: vendorRelationship.vendor_data?.operating_regions || [],
      taxIdType: defaultTaxIdType,
      taxNumber: vendorRelationship.vendor_tax_id || vendorRelationship.vendor_data?.tax_number || '',
      termsAccepted: isEditMode ? true : false,
    },
  });

  // Watch country field to update available tax ID types
  const selectedCountry = form.watch('address.country');

  const handleSubmit = (data: VendorOnboardingData) => {
    startTransition(async () => {
      try {
        // Combine country code and phone number
        const fullPhoneNumber = `${data.countryCode} ${data.contactPhone}`;
        
        const result = await updateVendorProfile({
          relationshipId: vendorRelationship.id,
          data: {
            ...data,
            contactPhone: fullPhoneNumber,
            onboardingCompleted: true,
          },
        });

        if (result.success) {
          toast.success(isEditMode ? 'Profile updated successfully!' : 'Profile completed successfully!');
          router.push(redirectUrl);
        } else {
          toast.error(result.error || 'Failed to update profile');
        }
      } catch (error) {
        console.error('Error updating vendor profile:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isEditMode ? 'Update Your Vendor Profile' : `Welcome to ${shipperName}'s Vendor Network`}</CardTitle>
        <CardDescription>
          {isEditMode 
            ? 'Update your company information and settings' 
            : 'Complete your profile to start managing rate cards and shipments'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Show LSP alert if vendor is also an LSP */}
        <LspVendorAlert vendorRelationshipId={vendorRelationship.id} />
        
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
            {/* Company Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Company Information</h3>
              
              <FormField
                control={form.control}
                name="companyName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Company Name</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Enter your company name" />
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
                    <FormLabel>Website (Optional)</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="https://example.com" />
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
                        {...field} 
                        placeholder="Briefly describe your company and services"
                        rows={4}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Contact Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Contact Information</h3>
              
              <FormField
                control={form.control}
                name="contactEmail"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact Email</FormLabel>
                    <FormControl>
                      <Input {...field} type="email" placeholder="vendor@example.com" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <div className="space-y-2">
                <FormLabel>Contact Phone</FormLabel>
                <div className="flex gap-2">
                  <FormField
                    control={form.control}
                    name="countryCode"
                    render={({ field }) => (
                      <FormItem className="w-[140px]">
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Code" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {COUNTRY_CODES.map((country) => (
                              <SelectItem key={country.code} value={country.code}>
                                <span className="flex items-center gap-2">
                                  <span>{country.flag}</span>
                                  <span>{country.code}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="contactPhone"
                    render={({ field }) => (
                      <FormItem className="flex-1">
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="412345678" 
                            maxLength={10}
                            onChange={(e) => {
                              // Only allow digits
                              const value = e.target.value.replace(/\D/g, '');
                              field.onChange(value);
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormDescription className="text-xs">
                  Enter phone number without country code (max 10 digits)
                </FormDescription>
              </div>
            </div>

            {/* Address */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Address</h3>
              
              <FormField
                control={form.control}
                name="address.street"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Street Address</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="address.city"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>City</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="address.state"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>State/Province (Optional)</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="address.country"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Country</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="address.postalCode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Postal Code</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Services */}
            <FormField
              control={form.control}
              name="services"
              render={() => (
                <FormItem>
                  <div className="mb-4">
                    <FormLabel className="text-base">Services Offered</FormLabel>
                    <FormDescription>
                      Select all services your company provides
                    </FormDescription>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    {AVAILABLE_SERVICES.map((service) => (
                      <FormField
                        key={service}
                        control={form.control}
                        name="services"
                        render={({ field }) => {
                          return (
                            <FormItem
                              key={service}
                              className="flex flex-row items-start space-x-3 space-y-0"
                            >
                              <FormControl>
                                <Checkbox
                                  checked={field.value?.includes(service)}
                                  onCheckedChange={(checked) => {
                                    return checked
                                      ? field.onChange([...field.value, service])
                                      : field.onChange(
                                          field.value?.filter((value) => value !== service)
                                        );
                                  }}
                                />
                              </FormControl>
                              <FormLabel className="font-normal">
                                {service}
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

            {/* Operating Regions */}
            <FormField
              control={form.control}
              name="operatingRegions"
              render={() => (
                <FormItem>
                  <div className="mb-4">
                    <FormLabel className="text-base">Operating Regions</FormLabel>
                    <FormDescription>
                      Select all regions where you operate
                    </FormDescription>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    {OPERATING_REGIONS.map((region) => (
                      <FormField
                        key={region}
                        control={form.control}
                        name="operatingRegions"
                        render={({ field }) => {
                          return (
                            <FormItem
                              key={region}
                              className="flex flex-row items-start space-x-3 space-y-0"
                            >
                              <FormControl>
                                <Checkbox
                                  checked={field.value?.includes(region)}
                                  onCheckedChange={(checked) => {
                                    return checked
                                      ? field.onChange([...field.value, region])
                                      : field.onChange(
                                          field.value?.filter((value) => value !== region)
                                        );
                                  }}
                                />
                              </FormControl>
                              <FormLabel className="font-normal">
                                {region}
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

            {/* Tax Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Tax Information</h3>
              <FormDescription className="text-sm text-muted-foreground">
                Your tax identification is used for invoice matching and verification. Select the appropriate ID type for your country.
              </FormDescription>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField
                  control={form.control}
                  name="taxIdType"
                  render={({ field }) => {
                    const availableTaxTypes = getTaxIdTypesForCountry(selectedCountry || 'Australia');
                    const currentTaxType = availableTaxTypes.find(t => t.type === field.value);

                    return (
                      <FormItem>
                        <FormLabel>Tax ID Type</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value || ''}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select tax ID type" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {availableTaxTypes.map((taxType) => (
                              <SelectItem key={taxType.type} value={taxType.type}>
                                {taxType.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {currentTaxType && (
                          <FormDescription>
                            {currentTaxType.description}
                          </FormDescription>
                        )}
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                <FormField
                  control={form.control}
                  name="taxNumber"
                  render={({ field }) => {
                    const availableTaxTypes = getTaxIdTypesForCountry(selectedCountry || 'Australia');
                    const currentTaxIdType = form.watch('taxIdType');
                    const currentTaxType = availableTaxTypes.find(t => t.type === currentTaxIdType);

                    return (
                      <FormItem>
                        <FormLabel>Tax Number</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder={currentTaxType?.placeholder || 'Enter your tax ID'}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />
              </div>
            </div>

            {/* Terms and Conditions */}
            <FormField
              control={form.control}
              name="termsAccepted"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>
                      I accept the terms and conditions
                    </FormLabel>
                    <FormDescription>
                      By checking this box, you agree to our vendor terms of service and privacy policy
                    </FormDescription>
                  </div>
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.back()}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving...' : (isEditMode ? 'Update Profile' : 'Complete Profile')}
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}