'use client';

import { useState } from 'react';
import { 
  Building2, 
  Calendar, 
  TrendingUp, 
  FileText, 
  Package, 
  AlertCircle,
  CheckCircle,
  Clock,
  BarChart3,
  Percent
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Separator } from '@kit/ui/separator';
import { formatDistance } from 'date-fns';

import { PartnerMetrics } from './partner-metrics';
import { PartnerRateCards } from './partner-rate-cards';
import { PartnerInvoices } from './partner-invoices';
import { UpdateMarkupDialog } from './update-markup-dialog';
import { ChargeCodeMarkupsManager } from './charge-code-markups-manager';

interface PartnerProfileViewProps {
  relationship: any;
  accountId: string;
}

export function PartnerProfileView({
  relationship,
  accountId
}: PartnerProfileViewProps) {
  const [showUpdateMarkup, setShowUpdateMarkup] = useState(false);

  const getStatusBadge = (status: string) => {
    const variants = {
      active: { variant: 'default' as const, icon: CheckCircle },
      pending: { variant: 'secondary' as const, icon: Clock },
      suspended: { variant: 'destructive' as const, icon: AlertCircle },
    };

    const statusConfig = variants[status as keyof typeof variants] || variants.pending;
    const { variant, icon: Icon } = statusConfig;

    return (
      <Badge variant={variant} className="gap-1">
        <Icon className="h-3 w-3" />
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {/* Profile Header */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              {relationship.partner_user.picture_url ? (
                <img
                  src={relationship.partner_user.picture_url}
                  alt={relationship.partner_user.name}
                  className="h-16 w-16 rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-muted">
                  <Building2 className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
              
              <div>
                <CardTitle className="text-2xl">
                  {relationship.partner_user.name}
                </CardTitle>
                <CardDescription className="mt-1">
                  {relationship.partner_user.email}
                </CardDescription>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              {getStatusBadge(relationship.status)}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowUpdateMarkup(true)}
              >
                Update Markup
              </Button>
            </div>
          </div>
        </CardHeader>
        
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Partnership Since</p>
              <p className="text-sm font-medium">
                {formatDistance(new Date(relationship.created_at), new Date(), {
                  addSuffix: true
                })}
              </p>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Current Markup</p>
              <p className="text-sm font-medium">
                {relationship.markup_type === 'percentage'
                  ? `${(relationship.markup_percentage * 100).toFixed(0)}%`
                  : `$${relationship.markup_percentage.toFixed(2)} per shipment`
                }
              </p>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Relationship Type</p>
              <p className="text-sm font-medium">
                {relationship.relationship_type === 'exclusive' ? 'Exclusive' : 'Non-Exclusive'}
              </p>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Approved Lanes</p>
              <p className="text-sm font-medium">
                {relationship.approved_lanes?.length || 0} lanes
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabs for different sections */}
      <Tabs defaultValue="metrics" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="metrics" className="gap-2">
            <BarChart3 className="h-4 w-4" />
            Metrics
          </TabsTrigger>
          <TabsTrigger value="markups" className="gap-2">
            <Percent className="h-4 w-4" />
            Markups
          </TabsTrigger>
          <TabsTrigger value="rate-cards" className="gap-2">
            <FileText className="h-4 w-4" />
            Rate Cards
          </TabsTrigger>
          <TabsTrigger value="invoices" className="gap-2">
            <Package className="h-4 w-4" />
            Invoices
          </TabsTrigger>
        </TabsList>

        <TabsContent value="metrics" className="mt-6">
          <PartnerMetrics
            relationshipId={relationship.id}
            accountId={accountId}
          />
        </TabsContent>

        <TabsContent value="markups" className="mt-6">
          <ChargeCodeMarkupsManager
            relationship={relationship}
            accountId={accountId}
          />
        </TabsContent>

        <TabsContent value="rate-cards" className="mt-6">
          <PartnerRateCards
            relationshipId={relationship.id}
            partnerUserId={relationship.partner_user_id}
            accountId={accountId}
          />
        </TabsContent>

        <TabsContent value="invoices" className="mt-6">
          <PartnerInvoices
            relationshipId={relationship.id}
            accountId={accountId}
          />
        </TabsContent>
      </Tabs>

      {/* Update Markup Dialog */}
      <UpdateMarkupDialog
        open={showUpdateMarkup}
        onOpenChange={setShowUpdateMarkup}
        relationship={relationship}
        onSuccess={() => {
          setShowUpdateMarkup(false);
          // Could trigger a refresh here
        }}
      />
    </div>
  );
}