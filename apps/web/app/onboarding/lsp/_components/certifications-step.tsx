'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';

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
import { Card, CardContent } from '@kit/ui/card';

const CERTIFICATION_TYPES = [
  'ISO 9001:2015 - Quality Management',
  'ISO 14001:2015 - Environmental Management',
  'ISO 45001:2018 - Occupational Health & Safety',
  'IATA - International Air Transport Association',
  'FIATA - International Federation of Freight Forwarders',
  'AEO - Authorized Economic Operator',
  'CTPAT - Customs Trade Partnership Against Terrorism',
  'GDP - Good Distribution Practice',
  'HACCP - Hazard Analysis Critical Control Points',
  'Other',
];

const INSURANCE_TYPES = [
  'General Liability',
  'Professional Indemnity',
  'Cargo Insurance',
  'Marine Insurance',
  'Aviation Insurance',
  'Motor Fleet Insurance',
  'Warehouse Legal Liability',
];

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'SGD', 'JPY', 'CNY'];

const CertificationSchema = z.object({
  type: z.string().min(1, 'Certification type is required'),
  number: z.string().min(1, 'Certificate number is required'),
  issuer: z.string().min(1, 'Issuer is required'),
  expiry_date: z.string().min(1, 'Expiry date is required'),
});

const CertificationsStepSchema = z.object({
  certifications: z.array(CertificationSchema).optional(),
  insurance_coverage: z.object({
    type: z.string().min(1, 'Insurance type is required'),
    amount: z.number().min(1, 'Insurance amount is required'),
    currency: z.string().min(1, 'Currency is required'),
    expiry: z.string().min(1, 'Expiry date is required'),
  }).optional(),
});

type CertificationsData = z.infer<typeof CertificationsStepSchema>;
type Certification = z.infer<typeof CertificationSchema>;

interface CertificationsStepProps {
  initialData: any;
  onComplete: (data: CertificationsData) => void;
  onBack: () => void;
  isLoading: boolean;
}

export function CertificationsStep({
  initialData,
  onComplete,
  onBack,
  isLoading
}: CertificationsStepProps) {
  const [certifications, setCertifications] = useState<Certification[]>(
    initialData?.certifications || []
  );

  const form = useForm<CertificationsData>({
    resolver: zodResolver(CertificationsStepSchema),
    defaultValues: {
      certifications: initialData?.certifications || [],
      insurance_coverage: initialData?.insurance_coverage || {
        type: '',
        amount: 0,
        currency: 'USD',
        expiry: '',
      },
    },
  });

  const addCertification = () => {
    setCertifications([
      ...certifications,
      { type: '', number: '', issuer: '', expiry_date: '' }
    ]);
  };

  const removeCertification = (index: number) => {
    setCertifications(certifications.filter((_, i) => i !== index));
    form.setValue('certifications', certifications.filter((_, i) => i !== index));
  };

  const updateCertification = (index: number, field: keyof Certification, value: string) => {
    const updated = [...certifications];
    updated[index] = { ...updated[index]!, [field]: value };
    setCertifications(updated);
    form.setValue('certifications', updated);
  };

  const onSubmit = (data: CertificationsData) => {
    onComplete({
      ...data,
      certifications: certifications.filter(cert => 
        cert.type && cert.number && cert.issuer && cert.expiry_date
      ),
    });
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        {/* Certifications */}
        <div className="space-y-4">
          <div>
            <FormLabel>Certifications</FormLabel>
            <FormDescription>
              Add your company certifications (optional)
            </FormDescription>
          </div>

          {certifications.map((cert, index) => (
            <Card key={index}>
              <CardContent className="pt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <FormLabel>Certification Type</FormLabel>
                    <Select
                      value={cert.type}
                      onValueChange={(value) => updateCertification(index, 'type', value)}
                      disabled={isLoading}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        {CERTIFICATION_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <FormLabel>Certificate Number</FormLabel>
                    <Input
                      value={cert.number}
                      onChange={(e) => updateCertification(index, 'number', e.target.value)}
                      placeholder="CERT-12345"
                      disabled={isLoading}
                    />
                  </div>

                  <div>
                    <FormLabel>Issuer</FormLabel>
                    <Input
                      value={cert.issuer}
                      onChange={(e) => updateCertification(index, 'issuer', e.target.value)}
                      placeholder="SGS, Bureau Veritas, etc."
                      disabled={isLoading}
                    />
                  </div>

                  <div>
                    <FormLabel>Expiry Date</FormLabel>
                    <Input
                      type="date"
                      value={cert.expiry_date}
                      onChange={(e) => updateCertification(index, 'expiry_date', e.target.value)}
                      disabled={isLoading}
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeCertification(index)}
                  className="mt-4"
                  disabled={isLoading}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Remove
                </Button>
              </CardContent>
            </Card>
          ))}

          <Button
            type="button"
            variant="outline"
            onClick={addCertification}
            disabled={isLoading}
            className="w-full"
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Certification
          </Button>
        </div>

        {/* Insurance Coverage */}
        <div className="space-y-4">
          <div>
            <FormLabel>Insurance Coverage</FormLabel>
            <FormDescription>
              Your primary business insurance (optional)
            </FormDescription>
          </div>

          <Card>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="insurance_coverage.type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Insurance Type</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        defaultValue={field.value}
                        disabled={isLoading}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {INSURANCE_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-2">
                  <FormField
                    control={form.control}
                    name="insurance_coverage.amount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Coverage Amount</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="5000000"
                            {...field}
                            onChange={(e) => field.onChange(parseFloat(e.target.value))}
                            disabled={isLoading}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="insurance_coverage.currency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Currency</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          disabled={isLoading}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {CURRENCIES.map((currency) => (
                              <SelectItem key={currency} value={currency}>
                                {currency}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="insurance_coverage.expiry"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Expiry Date</FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          {...field}
                          disabled={isLoading}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex justify-between">
          <Button 
            type="button" 
            variant="outline" 
            onClick={onBack}
            disabled={isLoading}
          >
            <ChevronLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
          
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