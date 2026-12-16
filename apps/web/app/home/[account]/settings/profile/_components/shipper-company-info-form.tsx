'use client';

import { useState, useTransition, useCallback } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Building2, Loader2, Upload } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@kit/ui/avatar';
import { Label } from '@kit/ui/label';
import { Spinner } from '@kit/ui/spinner';

import { updateShipperProfileAction, uploadShipperLogoAction, removeShipperLogoAction } from '../_lib/server/shipper-profile-actions';

const ShipperCompanyInfoSchema = z.object({
  legal_name: z.string().min(2, 'Legal name is required'),
  trading_name: z.string().optional(),
  description: z.string().optional(),
  business_registration_number: z.string().optional(),
  tax_id: z.string().min(1, 'Tax ID is required'),
  website_url: z.string().url().optional().or(z.literal('')),
  company_size: z.enum(['small', 'medium', 'large', 'enterprise']).optional(),
  primary_contact_name: z.string().optional(),
  primary_contact_email: z.string().email().optional().or(z.literal('')),
  primary_contact_phone: z.string().optional(),
  billing_email: z.string().email().optional().or(z.literal('')),
  billing_phone: z.string().optional(),
  // Address fields
  address_line1: z.string().optional(),
  address_line2: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postal_code: z.string().optional(),
  country: z.string().optional(),
});

type ShipperCompanyInfoFormData = z.infer<typeof ShipperCompanyInfoSchema>;

interface ShipperCompanyInfoFormProps {
  profile: any;
  accountId: string;
}

export function ShipperCompanyInfoForm({ profile, accountId }: ShipperCompanyInfoFormProps) {
  const [isPending, startTransition] = useTransition();
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  
  // Add timestamp to existing logo URL to prevent caching issues
  const initialLogoUrl = profile?.logo_url 
    ? (profile?.logo_url.includes('?') 
        ? `${profile.logo_url}&t=${Date.now()}`
        : `${profile.logo_url}?t=${Date.now()}`)
    : '';
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);

  const form = useForm<ShipperCompanyInfoFormData>({
    resolver: zodResolver(ShipperCompanyInfoSchema),
    defaultValues: {
      legal_name: profile?.legal_name || '',
      trading_name: profile?.trading_name || '',
      description: profile?.description || '',
      business_registration_number: profile?.business_registration_number || '',
      tax_id: profile?.tax_id || '',
      website_url: profile?.website_url || '',
      company_size: profile?.company_size || undefined,
      primary_contact_name: profile?.primary_contact_name || '',
      primary_contact_email: profile?.primary_contact_email || '',
      primary_contact_phone: profile?.primary_contact_phone || '',
      billing_email: profile?.billing_email || '',
      billing_phone: profile?.billing_phone || '',
      // Parse address if it exists
      address_line1: profile?.address?.line1 || profile?.address?.addressLine1 || '',
      address_line2: profile?.address?.line2 || profile?.address?.addressLine2 || '',
      city: profile?.address?.city || '',
      state: profile?.address?.state || '',
      postal_code: profile?.address?.postal_code || profile?.address?.postalCode || '',
      country: profile?.address?.country || '',
    },
  });

  const handleLogoRemove = useCallback(async () => {
    const confirmDelete = window.confirm(
      'Are you sure you want to remove the company logo? This will revert to the default Trizel logo.'
    );
    
    if (!confirmDelete) return;

    setIsUploadingLogo(true);
    
    try {
      const result = await removeShipperLogoAction({ accountId });
      if (result.success) {
        setLogoUrl('');
        toast.success('Logo removed successfully');
      } else {
        toast.error(result.error || 'Failed to remove logo');
      }
    } catch (error) {
      toast.error('Failed to remove logo');
    } finally {
      setIsUploadingLogo(false);
    }
  }, [accountId]);

  const handleLogoUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/svg+xml'];
    if (!validTypes.includes(file.type)) {
      toast.error('Please upload a valid image file (JPEG, PNG, or SVG)');
      return;
    }

    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error('File size must be less than 2MB');
      return;
    }

    setIsUploadingLogo(true);
    const formData = new FormData();
    formData.append('logo', file);
    formData.append('accountId', accountId);

    try {
      const result = await uploadShipperLogoAction(formData);
      if (result.success && result.url) {
        // Force refresh by adding a unique timestamp
        const newUrl = result.url.includes('?') 
          ? `${result.url}&refresh=${Date.now()}`
          : `${result.url}?refresh=${Date.now()}`;
        setLogoUrl(newUrl);
        
        // Force the browser to reload the image
        const img = new Image();
        img.src = newUrl;
        
        toast.success('Logo uploaded successfully');
      } else {
        toast.error('Failed to upload logo');
      }
    } catch (error) {
      toast.error('Failed to upload logo');
    } finally {
      setIsUploadingLogo(false);
    }
  }, [accountId]);

  const onSubmit = (data: ShipperCompanyInfoFormData) => {
    startTransition(async () => {
      try {
        // Construct address object
        const address = {
          line1: data.address_line1,
          line2: data.address_line2,
          city: data.city,
          state: data.state,
          postal_code: data.postal_code,
          country: data.country,
        };

        const result = await updateShipperProfileAction({
          accountId,
          data: {
            legal_name: data.legal_name,
            trading_name: data.trading_name,
            description: data.description,
            business_registration_number: data.business_registration_number,
            tax_id: data.tax_id,
            website_url: data.website_url || null,
            company_size: data.company_size,
            primary_contact_name: data.primary_contact_name,
            primary_contact_email: data.primary_contact_email,
            primary_contact_phone: data.primary_contact_phone,
            billing_email: data.billing_email,
            billing_phone: data.billing_phone,
            address,
          },
        });

        if (result.success) {
          toast.success('Company information updated successfully');
        } else {
          toast.error(result.error || 'Failed to update company information');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-5 w-5" />
          Company Information
        </CardTitle>
        <CardDescription>
          Manage your company&apos;s basic information and contact details
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Logo Upload Section */}
            <div className="flex items-center gap-6 p-4 border rounded-lg bg-muted/30">
              <Avatar className="h-24 w-24">
                <AvatarImage src={logoUrl} alt="Company Logo" />
                <AvatarFallback>
                  <Building2 className="h-12 w-12 text-muted-foreground" />
                </AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <Label htmlFor="logo-upload" className="text-base font-semibold">Company Logo</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  Upload your company logo (JPEG, PNG, or SVG, max 2MB)
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingLogo}
                    onClick={() => document.getElementById('logo-upload')?.click()}
                  >
                    {isUploadingLogo ? (
                      <><Spinner className="h-4 w-4 mr-2" />Uploading...</>
                    ) : (
                      <><Upload className="h-4 w-4 mr-2" />Upload Logo</>
                    )}
                  </Button>
                  <input
                    id="logo-upload"
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/svg+xml"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                  {logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleLogoRemove}
                      disabled={isUploadingLogo}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </div>
            
            {/* Company Details */}
            <div className="grid gap-4 md:grid-cols-2">
              <FormField
                control={form.control}
                name="legal_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Legal Name *</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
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
                      <Input {...field} />
                    </FormControl>
                    <FormDescription>If different from legal name</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <FormField
                control={form.control}
                name="tax_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tax ID *</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <FormField
                control={form.control}
                name="business_registration_number"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Business Registration Number</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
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
                      <Input {...field} type="url" placeholder="https://example.com" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <FormField
                control={form.control}
                name="company_size"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Company Size</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select company size" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="small">Small (1-50 employees)</SelectItem>
                        <SelectItem value="medium">Medium (51-250 employees)</SelectItem>
                        <SelectItem value="large">Large (251-1000 employees)</SelectItem>
                        <SelectItem value="enterprise">Enterprise (1000+ employees)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Company Description</FormLabel>
                  <FormControl>
                    <Textarea 
                      {...field} 
                      rows={4}
                      placeholder="Brief description of your company and its activities"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            {/* Contact Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Primary Contact</h3>
              <div className="grid gap-4 md:grid-cols-3">
                <FormField
                  control={form.control}
                  name="primary_contact_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Contact Name</FormLabel>
                      <FormControl>
                        <Input {...field} />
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
                      <FormLabel>Contact Email</FormLabel>
                      <FormControl>
                        <Input {...field} type="email" />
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
                      <FormLabel>Contact Phone</FormLabel>
                      <FormControl>
                        <Input {...field} type="tel" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>
            
            {/* Billing Contact */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Billing Contact</h3>
              <div className="grid gap-4 md:grid-cols-2">
                <FormField
                  control={form.control}
                  name="billing_email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Billing Email</FormLabel>
                      <FormControl>
                        <Input {...field} type="email" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="billing_phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Billing Phone</FormLabel>
                      <FormControl>
                        <Input {...field} type="tel" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>
            
            {/* Address */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Business Address</h3>
              <div className="grid gap-4">
                <FormField
                  control={form.control}
                  name="address_line1"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Address Line 1</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="address_line2"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Address Line 2</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <div className="grid gap-4 md:grid-cols-4">
                  <FormField
                    control={form.control}
                    name="city"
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
                    name="state"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>State/Province</FormLabel>
                        <FormControl>
                          <Input {...field} />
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
                        <FormLabel>Postal Code</FormLabel>
                        <FormControl>
                          <Input {...field} />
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
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            </div>
            
            <div className="flex justify-end">
              <Button type="submit" disabled={isPending}>
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}