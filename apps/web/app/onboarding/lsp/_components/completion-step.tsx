'use client';

import { CheckCircle2, Building2, Truck, Globe, Shield, CreditCard } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { Spinner } from '@kit/ui/spinner';

interface CompletionStepProps {
  formData: any;
  accountName: string;
  onBack: () => void;
  isLoading: boolean;
}

export function CompletionStep({
  formData,
  accountName,
  onBack,
  isLoading
}: CompletionStepProps) {
  const router = useRouter();

  const handleComplete = () => {
    router.push('/home');
  };

  return (
    <div className="space-y-8">
      {/* Success Message */}
      <div className="text-center space-y-4">
        <div className="flex justify-center">
          <CheckCircle2 className="h-16 w-16 text-green-500" />
        </div>
        <h2 className="text-2xl font-bold">Profile Complete!</h2>
        <p className="text-muted-foreground max-w-md mx-auto">
          Your LSP profile for {accountName} has been successfully set up. 
          You&apos;re now ready to start connecting with customers and managing your logistics operations.
        </p>
      </div>

      {/* Profile Summary */}
      <div className="space-y-6">
        <h3 className="text-lg font-semibold">Profile Summary</h3>
        
        {/* Company Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-5 w-5" />
              Company Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Legal Name:</span>
                <p className="font-medium">{formData.legal_name}</p>
              </div>
              {formData.trading_name && (
                <div>
                  <span className="text-muted-foreground">Trading Name:</span>
                  <p className="font-medium">{formData.trading_name}</p>
                </div>
              )}
              <div>
                <span className="text-muted-foreground">Tax ID:</span>
                <p className="font-medium">{formData.tax_id}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Company Size:</span>
                <p className="font-medium capitalize">{formData.company_size}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Services */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Truck className="h-5 w-5" />
              Services & Capabilities
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground mb-2">Freight Modes:</p>
              <div className="flex flex-wrap gap-2">
                {formData.freight_modes?.map((mode: string) => (
                  <Badge key={mode} variant="secondary">
                    {mode.replace('_', ' ').toUpperCase()}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm text-muted-foreground mb-2">Service Types:</p>
              <div className="flex flex-wrap gap-2">
                {formData.service_types?.map((service: string) => (
                  <Badge key={service} variant="outline">
                    {service.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Coverage */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe className="h-5 w-5" />
              Geographic Coverage
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {formData.regions_covered?.map((region: any) => (
                <div key={region.value}>
                  <p className="font-medium text-sm">{region.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {region.countries.length} countries covered
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Certifications */}
        {formData.certifications && formData.certifications.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-5 w-5" />
                Certifications
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {formData.certifications.map((cert: any, index: number) => (
                  <div key={index} className="text-sm">
                    <p className="font-medium">{cert.type}</p>
                    <p className="text-xs text-muted-foreground">
                      {cert.issuer} • Expires: {new Date(cert.expiry_date).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Payment */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-5 w-5" />
              Payment Information
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Payment Terms:</span>
                <p className="font-medium">{formData.payment_terms}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Preferred Currency:</span>
                <p className="font-medium">{formData.preferred_currency}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Separator />

      {/* Actions */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">What&apos;s Next?</h3>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>✓ Start inviting your customers to connect</p>
          <p>✓ Upload your rate cards for different trade lanes</p>
          <p>✓ Respond to RFQs from potential customers</p>
          <p>✓ Track your shipments and invoices</p>
        </div>
      </div>

      <div className="flex justify-between">
        <Button 
          type="button" 
          variant="outline" 
          onClick={onBack}
          disabled={isLoading}
        >
          Review Details
        </Button>
        
        <Button 
          onClick={handleComplete}
          disabled={isLoading}
          size="lg"
        >
          {isLoading ? (
            <>
              <Spinner className="mr-2 h-4 w-4" />
              Completing...
            </>
          ) : (
            'Go to Dashboard'
          )}
        </Button>
      </div>
    </div>
  );
}