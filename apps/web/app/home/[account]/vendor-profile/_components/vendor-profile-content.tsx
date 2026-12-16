'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Building2, Globe, Mail, Phone, MapPin, Calendar, Edit } from 'lucide-react';

import { VendorLspProfileLink } from './vendor-lsp-profile-link';

interface VendorData {
  companyName: string;
  vendorCode: string;
  status: string;
  joinedDate: string;
  website: string;
  email: string;
  phone: string;
  address: {
    street: string;
    city: string;
    country: string;
    postalCode: string;
  };
  description: string;
  services: string[];
  certifications: string[];
  operatingRegions?: string[];
  paymentTerms?: string | null;
  creditLimit?: number | null;
  currency?: string | null;
  taxNumber?: string | null;
  complianceStatus?: string | null;
  complianceExpiry?: string | null;
  insuranceExpiry?: string | null;
  statistics: {
    totalRateCards: number;
    activeRateCards: number;
    pendingApprovals: number;
    totalLanes: number;
    onTimeDelivery: number;
    customerSatisfaction: number;
  };
  shipperName: string;
  accountSlug: string;
}

interface VendorProfileContentProps {
  initialData: VendorData;
  vendorRelationshipId: string;
}

export function VendorProfileContent({ initialData, vendorRelationshipId }: VendorProfileContentProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [vendorData, setVendorData] = useState(initialData);

  const handleEditClick = () => {
    // Redirect to vendor onboarding form with the existing data
    window.location.href = `/home/${initialData.accountSlug}/vendor-onboarding?relationshipId=${vendorRelationshipId}`;
  };

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Vendor Profile</h1>
          <p className="text-muted-foreground mt-2">
            Manage your company profile and business information
          </p>
        </div>
        <Button onClick={handleEditClick} variant="outline">
          <Edit className="mr-2 h-4 w-4" />
          Edit Profile
        </Button>
      </div>

      {/* Company Overview Card */}
      <Card>
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="text-2xl">{vendorData.companyName}</CardTitle>
              <CardDescription className="mt-2">
                Vendor Code: {vendorData.vendorCode}
              </CardDescription>
            </div>
            <Badge variant={vendorData.status === 'active' ? 'default' : 'secondary'}>
              {vendorData.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground mb-6">{vendorData.description}</p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">{vendorData.website}</span>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">{vendorData.email}</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">{vendorData.phone}</span>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">Joined {vendorData.joinedDate}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* LSP Profile Link - Show if vendor is also an LSP */}
      <VendorLspProfileLink vendorRelationshipId={vendorRelationshipId} />

      {/* Tabs for different sections */}
      <Tabs defaultValue="services" className="space-y-6">
        <TabsList>
          <TabsTrigger value="services">Services & Capabilities</TabsTrigger>
          <TabsTrigger value="performance">Performance Metrics</TabsTrigger>
          <TabsTrigger value="contact">Contact Information</TabsTrigger>
        </TabsList>

        <TabsContent value="services" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Services Offered</CardTitle>
                <CardDescription>
                  Core logistics services provided
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {vendorData.services.map((service) => (
                    <Badge key={service} variant="secondary">
                      {service}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Certifications</CardTitle>
                <CardDescription>
                  Industry certifications and memberships
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {vendorData.certifications.map((cert) => (
                    <Badge key={cert} variant="outline">
                      {cert}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="performance" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Rate Cards</CardTitle>
                <CardDescription>Total rate cards managed</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{vendorData.statistics.totalRateCards}</div>
                <p className="text-sm text-muted-foreground mt-2">
                  {vendorData.statistics.activeRateCards} active, {vendorData.statistics.pendingApprovals} pending
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>On-Time Delivery</CardTitle>
                <CardDescription>Delivery performance rate</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{vendorData.statistics.onTimeDelivery}%</div>
                <p className="text-sm text-muted-foreground mt-2">
                  Based on last 90 days
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Customer Rating</CardTitle>
                <CardDescription>Average satisfaction score</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{vendorData.statistics.customerSatisfaction}/5.0</div>
                <p className="text-sm text-muted-foreground mt-2">
                  From shipper feedback
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="contact" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Contact Information</CardTitle>
              <CardDescription>
                Primary contact details and office location
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-medium mb-4">Contact Details</h4>
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <span>{vendorData.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span>{vendorData.phone}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Globe className="h-4 w-4 text-muted-foreground" />
                      <span>{vendorData.website}</span>
                    </div>
                  </div>
                </div>
                
                <div>
                  <h4 className="font-medium mb-4">Office Address</h4>
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground mt-1" />
                    <div>
                      <p>{vendorData.address.street}</p>
                      <p>{vendorData.address.city}, {vendorData.address.country}</p>
                      <p>{vendorData.address.postalCode}</p>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}