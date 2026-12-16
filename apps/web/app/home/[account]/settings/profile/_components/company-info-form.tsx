'use client';

import { useState, useTransition, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Avatar, AvatarFallback, AvatarImage } from '@kit/ui/avatar';
import { Upload, Building2 } from 'lucide-react';
import { updateCompanyInfoAction, uploadCompanyLogoAction, removeCompanyLogoAction } from '../_lib/server/lsp-profile-actions';

const CompanyInfoSchema = z.object({
  legal_name: z.string().min(1, 'Legal name is required'),
  trading_name: z.string().optional(),
  tax_id: z.string().min(1, 'Tax ID is required'),
  date_established: z.string().optional(),
  website_url: z.string().url('Please enter a valid URL').optional().or(z.literal('')),
  company_size: z.enum(['small', 'medium', 'large', 'enterprise']).optional(),
  company_description: z.string().optional(),
  address_line_1: z.string().optional(),
  address_line_2: z.string().optional(),
  city: z.string().optional(),
  state_province: z.string().optional(),
  postal_code: z.string().optional(),
  country: z.string().optional(),
  primary_contact_name: z.string().optional(),
  primary_contact_email: z.string().email('Please enter a valid email').optional().or(z.literal('')),
  primary_contact_phone: z.string().optional(),
});

type CompanyInfoFormData = z.infer<typeof CompanyInfoSchema>;

interface CompanyInfoFormProps {
  profile: any;
  accountId: string;
}

export function CompanyInfoForm({ profile, accountId }: CompanyInfoFormProps) {
  const [isPending, startTransition] = useTransition();
  // Add timestamp to existing logo URL to prevent caching issues
  const initialLogoUrl = profile?.logo_url 
    ? (profile.logo_url.includes('?') 
        ? `${profile.logo_url}&t=${Date.now()}`
        : `${profile.logo_url}?t=${Date.now()}`)
    : '';
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  
  const form = useForm<CompanyInfoFormData>({
    resolver: zodResolver(CompanyInfoSchema),
    defaultValues: {
      legal_name: profile?.legal_name || '',
      trading_name: profile?.trading_name || '',
      tax_id: profile?.tax_id || '',
      date_established: profile?.date_established || '',
      website_url: profile?.website_url || '',
      company_size: profile?.company_size || undefined,
      company_description: profile?.company_description || '',
      address_line_1: profile?.address_line_1 || '',
      address_line_2: profile?.address_line_2 || '',
      city: profile?.city || '',
      state_province: profile?.state_province || '',
      postal_code: profile?.postal_code || '',
      country: profile?.country || '',
      primary_contact_name: profile?.primary_contact_name || '',
      primary_contact_email: profile?.primary_contact_email || '',
      primary_contact_phone: profile?.primary_contact_phone || '',
    },
  });

  const onSubmit = (data: CompanyInfoFormData) => {
    startTransition(async () => {
      try {
        await updateCompanyInfoAction({ ...data, accountId });
        toast.success('Company information updated successfully');
      } catch (error) {
        toast.error('Failed to update company information');
      }
    });
  };

  const handleLogoRemove = useCallback(async () => {
    const confirmDelete = window.confirm(
      'Are you sure you want to remove the company logo? This will revert to the default Trizel logo.'
    );
    
    if (!confirmDelete) return;

    setIsUploadingLogo(true);
    
    try {
      const result = await removeCompanyLogoAction({ accountId });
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
      const result = await uploadCompanyLogoAction(formData);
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

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Basic Information</CardTitle>
          <CardDescription>
            Update your company&apos;s basic information and legal details
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="legal_name">Legal Name *</Label>
              <Input
                id="legal_name"
                {...form.register('legal_name')}
                placeholder="ABC Logistics Inc."
              />
              {form.formState.errors.legal_name && (
                <p className="text-sm text-destructive">{form.formState.errors.legal_name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="trading_name">Trading Name</Label>
              <Input
                id="trading_name"
                {...form.register('trading_name')}
                placeholder="ABC Logistics"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tax_id">Tax ID *</Label>
              <Input
                id="tax_id"
                {...form.register('tax_id')}
                placeholder="XX-XXXXXXX"
              />
              {form.formState.errors.tax_id && (
                <p className="text-sm text-destructive">{form.formState.errors.tax_id.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="date_established">Date Established</Label>
              <Input
                id="date_established"
                type="date"
                {...form.register('date_established')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="website_url">Website</Label>
              <Input
                id="website_url"
                type="url"
                {...form.register('website_url')}
                placeholder="https://example.com"
              />
              {form.formState.errors.website_url && (
                <p className="text-sm text-destructive">{form.formState.errors.website_url.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="company_size">Company Size</Label>
              <Select 
                value={form.watch('company_size')} 
                onValueChange={(value) => form.setValue('company_size', value as any)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select company size" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="small">Small (1-50 employees)</SelectItem>
                  <SelectItem value="medium">Medium (51-250 employees)</SelectItem>
                  <SelectItem value="large">Large (251-1000 employees)</SelectItem>
                  <SelectItem value="enterprise">Enterprise (1000+ employees)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="company_description">Company Description</Label>
            <Textarea
              id="company_description"
              {...form.register('company_description')}
              placeholder="Brief description of your company and services..."
              rows={4}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Address Information</CardTitle>
          <CardDescription>
            Your company&apos;s registered address
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="address_line_1">Address Line 1</Label>
              <Input
                id="address_line_1"
                {...form.register('address_line_1')}
                placeholder="123 Main Street"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="address_line_2">Address Line 2</Label>
              <Input
                id="address_line_2"
                {...form.register('address_line_2')}
                placeholder="Suite 100"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="city">City</Label>
              <Input
                id="city"
                {...form.register('city')}
                placeholder="New York"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="state_province">State/Province</Label>
              <Input
                id="state_province"
                {...form.register('state_province')}
                placeholder="NY"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="postal_code">Postal Code</Label>
              <Input
                id="postal_code"
                {...form.register('postal_code')}
                placeholder="10001"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="country">Country</Label>
              <Input
                id="country"
                {...form.register('country')}
                placeholder="United States"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Primary Contact</CardTitle>
          <CardDescription>
            Main point of contact for business inquiries
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="primary_contact_name">Contact Name</Label>
              <Input
                id="primary_contact_name"
                {...form.register('primary_contact_name')}
                placeholder="John Doe"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="primary_contact_email">Contact Email</Label>
              <Input
                id="primary_contact_email"
                type="email"
                {...form.register('primary_contact_email')}
                placeholder="john@example.com"
              />
              {form.formState.errors.primary_contact_email && (
                <p className="text-sm text-destructive">{form.formState.errors.primary_contact_email.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="primary_contact_phone">Contact Phone</Label>
              <Input
                id="primary_contact_phone"
                {...form.register('primary_contact_phone')}
                placeholder="+1 234 567 8900"
              />
            </div>
          </div>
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