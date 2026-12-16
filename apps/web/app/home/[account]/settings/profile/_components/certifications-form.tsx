'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Plus, X, Shield, FileCheck } from 'lucide-react';
import { updateCertificationsAction } from '../_lib/server/lsp-profile-actions';

const CertificationsSchema = z.object({
  certifications: z.array(z.object({
    type: z.string(),
    number: z.string(),
    expiry_date: z.string().optional(),
    issuer: z.string().optional(),
  })),
  insurance_coverage: z.object({
    type: z.string().optional(),
    amount: z.number().optional(),
    currency: z.string().optional(),
    expiry: z.string().optional(),
  }).optional(),
});

type CertificationsFormData = z.infer<typeof CertificationsSchema>;

interface CertificationsFormProps {
  profile: any;
}

const certificationTypes = [
  'ISO 9001:2015',
  'ISO 14001:2015',
  'ISO 45001:2018',
  'AEO',
  'C-TPAT',
  'IATA',
  'FIATA',
  'GDP',
  'HACCP',
  'Other'
];

const insuranceTypes = [
  'General Liability',
  'Cargo Insurance',
  'Professional Indemnity',
  'Marine Insurance',
  'Warehouse Legal Liability',
  'Errors & Omissions',
];

const currencies = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'JPY', 'CNY'];

export function CertificationsForm({ profile }: CertificationsFormProps) {
  const [isPending, startTransition] = useTransition();
  const [showNewCertification, setShowNewCertification] = useState(false);
  
  const form = useForm<CertificationsFormData>({
    resolver: zodResolver(CertificationsSchema),
    defaultValues: {
      certifications: profile?.certifications || [],
      insurance_coverage: profile?.insurance_coverage || {
        type: '',
        amount: 0,
        currency: 'USD',
        expiry: '',
      },
    },
  });

  const [newCertification, setNewCertification] = useState({
    type: '',
    number: '',
    expiry_date: '',
    issuer: '',
  });

  const onSubmit = (data: CertificationsFormData) => {
    startTransition(async () => {
      try {
        await updateCertificationsAction(data);
        toast.success('Certifications updated successfully');
      } catch (error) {
        toast.error('Failed to update certifications');
      }
    });
  };

  const addCertification = () => {
    if (newCertification.type && newCertification.number) {
      const current = form.getValues('certifications');
      form.setValue('certifications', [...current, newCertification]);
      setNewCertification({ type: '', number: '', expiry_date: '', issuer: '' });
      setShowNewCertification(false);
    }
  };

  const removeCertification = (index: number) => {
    const current = form.getValues('certifications');
    form.setValue('certifications', current.filter((_, i) => i !== index));
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileCheck className="h-5 w-5" />
            Certifications
          </CardTitle>
          <CardDescription>
            Industry certifications and compliance standards
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Existing Certifications */}
          <div className="space-y-3">
            {form.watch('certifications').map((cert, index) => (
              <div key={index} className="p-4 border rounded-lg space-y-2">
                <div className="flex justify-between items-start">
                  <div className="space-y-1">
                    <div className="font-medium">{cert.type}</div>
                    <div className="text-sm text-muted-foreground">
                      Certificate: {cert.number}
                    </div>
                    {cert.issuer && (
                      <div className="text-sm text-muted-foreground">
                        Issuer: {cert.issuer}
                      </div>
                    )}
                    {cert.expiry_date && (
                      <div className="text-sm text-muted-foreground">
                        Expires: {new Date(cert.expiry_date).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => removeCertification(index)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Add New Certification */}
          {showNewCertification ? (
            <div className="p-4 border rounded-lg space-y-4 bg-muted/50">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Certification Type</Label>
                  <Select
                    value={newCertification.type}
                    onValueChange={(value) => setNewCertification({ ...newCertification, type: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {certificationTypes.map((type) => (
                        <SelectItem key={type} value={type}>{type}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Certificate Number</Label>
                  <Input
                    value={newCertification.number}
                    onChange={(e) => setNewCertification({ ...newCertification, number: e.target.value })}
                    placeholder="CERT-123456"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Issuer</Label>
                  <Input
                    value={newCertification.issuer}
                    onChange={(e) => setNewCertification({ ...newCertification, issuer: e.target.value })}
                    placeholder="SGS, Bureau Veritas, etc."
                  />
                </div>

                <div className="space-y-2">
                  <Label>Expiry Date</Label>
                  <Input
                    type="date"
                    value={newCertification.expiry_date}
                    onChange={(e) => setNewCertification({ ...newCertification, expiry_date: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowNewCertification(false);
                    setNewCertification({ type: '', number: '', expiry_date: '', issuer: '' });
                  }}
                >
                  Cancel
                </Button>
                <Button type="button" onClick={addCertification}>
                  Add Certification
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowNewCertification(true)}
              className="w-full"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Certification
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Insurance Coverage
          </CardTitle>
          <CardDescription>
            Business insurance and liability coverage
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="insurance_type">Insurance Type</Label>
              <Select
                value={form.watch('insurance_coverage.type')}
                onValueChange={(value) => form.setValue('insurance_coverage.type', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select insurance type" />
                </SelectTrigger>
                <SelectContent>
                  {insuranceTypes.map((type) => (
                    <SelectItem key={type} value={type}>{type}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="insurance_amount">Coverage Amount</Label>
              <Input
                id="insurance_amount"
                type="number"
                value={form.watch('insurance_coverage.amount') || ''}
                onChange={(e) => form.setValue('insurance_coverage.amount', parseFloat(e.target.value))}
                placeholder="5000000"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="insurance_currency">Currency</Label>
              <Select
                value={form.watch('insurance_coverage.currency')}
                onValueChange={(value) => form.setValue('insurance_coverage.currency', value)}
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

            <div className="space-y-2">
              <Label htmlFor="insurance_expiry">Expiry Date</Label>
              <Input
                id="insurance_expiry"
                type="date"
                value={form.watch('insurance_coverage.expiry') || ''}
                onChange={(e) => form.setValue('insurance_coverage.expiry', e.target.value)}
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