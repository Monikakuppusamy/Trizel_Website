'use client';

import { useState } from 'react';
import { Building2, MapPin, Globe, Phone, Mail, Hash, Calendar, Briefcase, Package, CreditCard } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { If } from '@kit/ui/if';

import { CustomerDetails } from '../../_lib/server/get-customer-details';
import { EditCustomerProfileDialog } from './edit-customer-profile-dialog';

interface CustomerProfileCardProps {
  customer: CustomerDetails;
  accountSlug: string;
}

export function CustomerProfileCard({ customer, accountSlug }: CustomerProfileCardProps) {
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  
  // Extract customer profile data
  const profileData = customer.customer_data || {};
  const companyInfo = profileData.company_info || {};
  const address = profileData.address || {};
  const businessDetails = profileData.business_details || {};
  const shippingRequirements = profileData.shipping_requirements || {};
  const billingPreferences = profileData.billing_preferences || {};

  const hasProfileData = Object.keys(profileData).length > 0 && 
    (Object.keys(companyInfo).length > 0 || Object.keys(businessDetails).length > 0);

  return (
    <>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Company Profile</CardTitle>
                <CardDescription>
                  {hasProfileData ? 'Customer business information' : 'No profile information available'}
                </CardDescription>
              </div>
              <If condition={customer.source_type === 'customer_relationship'}>
                <Button onClick={() => setIsEditDialogOpen(true)}>
                  Edit Profile
                </Button>
              </If>
            </div>
          </CardHeader>
          <CardContent>
            <If condition={!hasProfileData}>
              <div className="text-center py-8">
                <Building2 className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-muted-foreground mb-4">
                  Customer profile information has not been provided yet.
                </p>
                <If condition={customer.source_type === 'customer_relationship'}>
                  <Button variant="outline" onClick={() => setIsEditDialogOpen(true)}>
                    Add Profile Information
                  </Button>
                </If>
              </div>
            </If>

            <If condition={hasProfileData}>
              <div className="grid gap-6 md:grid-cols-2">
                {/* Company Information */}
                <div className="space-y-4">
                  <h3 className="font-semibold">Company Information</h3>
                  
                  <div className="space-y-3">
                    <If condition={companyInfo.legal_name}>
                      <div className="flex items-start gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm text-muted-foreground">Legal Name</p>
                          <p className="font-medium">{companyInfo.legal_name}</p>
                        </div>
                      </div>
                    </If>

                    <If condition={companyInfo.tax_number}>
                      <div className="flex items-start gap-2">
                        <Hash className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm text-muted-foreground">Tax Number</p>
                          <p className="font-medium">{companyInfo.tax_number}</p>
                        </div>
                      </div>
                    </If>

                    <If condition={companyInfo.year_established}>
                      <div className="flex items-start gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm text-muted-foreground">Year Established</p>
                          <p className="font-medium">{companyInfo.year_established}</p>
                        </div>
                      </div>
                    </If>
                  </div>
                </div>

                {/* Address */}
                <div className="space-y-4">
                  <h3 className="font-semibold">Address</h3>
                  
                  <If condition={address.street || address.city || address.country}>
                    <div className="flex items-start gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                      <div>
                        <If condition={address.street}>
                          <p className="font-medium">{address.street}</p>
                        </If>
                        <p className="text-sm text-muted-foreground">
                          {[address.city, address.state, address.postal_code].filter(Boolean).join(', ')}
                        </p>
                        <If condition={address.country}>
                          <p className="text-sm text-muted-foreground">{address.country}</p>
                        </If>
                      </div>
                    </div>
                  </If>
                </div>
              </div>

              {/* Business Details */}
              <If condition={Object.keys(businessDetails).length > 0}>
                <div className="border-t pt-6 mt-6">
                  <h3 className="font-semibold mb-4">Business Details</h3>
                  
                  <div className="grid gap-4 md:grid-cols-3">
                    <If condition={businessDetails.industry}>
                      <div className="flex items-start gap-2">
                        <Briefcase className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm text-muted-foreground">Industry</p>
                          <p className="font-medium">{businessDetails.industry}</p>
                        </div>
                      </div>
                    </If>

                    <If condition={businessDetails.company_size}>
                      <div>
                        <p className="text-sm text-muted-foreground">Company Size</p>
                        <p className="font-medium">{businessDetails.company_size}</p>
                      </div>
                    </If>

                    <If condition={businessDetails.annual_shipping_volume}>
                      <div>
                        <p className="text-sm text-muted-foreground">Annual Shipping Volume</p>
                        <p className="font-medium">{businessDetails.annual_shipping_volume}</p>
                      </div>
                    </If>
                  </div>

                  <If condition={businessDetails.primary_commodities?.length > 0}>
                    <div className="mt-4">
                      <p className="text-sm text-muted-foreground mb-2">Primary Commodities</p>
                      <div className="flex flex-wrap gap-2">
                        {businessDetails.primary_commodities.map((commodity: string) => (
                          <Badge key={commodity} variant="secondary">
                            {commodity}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </If>
                </div>
              </If>

              {/* Shipping Requirements */}
              <If condition={Object.keys(shippingRequirements).length > 0}>
                <div className="border-t pt-6 mt-6">
                  <h3 className="font-semibold mb-4">Shipping Requirements</h3>
                  
                  <div className="space-y-4">
                    <If condition={shippingRequirements.preferred_transport_modes?.length > 0}>
                      <div>
                        <p className="text-sm text-muted-foreground mb-2">Preferred Transport Modes</p>
                        <div className="flex flex-wrap gap-2">
                          {shippingRequirements.preferred_transport_modes.map((mode: string) => (
                            <Badge key={mode} variant="outline">
                              <Package className="h-3 w-3 mr-1" />
                              {mode}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </If>

                    <If condition={shippingRequirements.special_handling_requirements}>
                      <div>
                        <p className="text-sm text-muted-foreground">Special Handling Requirements</p>
                        <p className="font-medium">{shippingRequirements.special_handling_requirements}</p>
                      </div>
                    </If>
                  </div>
                </div>
              </If>

              {/* Billing Preferences */}
              <If condition={Object.keys(billingPreferences).length > 0}>
                <div className="border-t pt-6 mt-6">
                  <h3 className="font-semibold mb-4">Billing Preferences</h3>
                  
                  <div className="grid gap-4 md:grid-cols-3">
                    <If condition={billingPreferences.payment_terms}>
                      <div className="flex items-start gap-2">
                        <CreditCard className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm text-muted-foreground">Payment Terms</p>
                          <p className="font-medium">{billingPreferences.payment_terms}</p>
                        </div>
                      </div>
                    </If>

                    <If condition={billingPreferences.currency}>
                      <div>
                        <p className="text-sm text-muted-foreground">Currency</p>
                        <p className="font-medium">{billingPreferences.currency}</p>
                      </div>
                    </If>

                    <If condition={billingPreferences.billing_cycle}>
                      <div>
                        <p className="text-sm text-muted-foreground">Billing Cycle</p>
                        <p className="font-medium">{billingPreferences.billing_cycle}</p>
                      </div>
                    </If>
                  </div>
                </div>
              </If>
            </If>
          </CardContent>
        </Card>
      </div>

      <EditCustomerProfileDialog
        customer={customer}
        accountSlug={accountSlug}
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
      />
    </>
  );
}