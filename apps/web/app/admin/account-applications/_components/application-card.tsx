'use client';

import { useState } from 'react';
import Link from 'next/link';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import {
  Building2,
  Calendar,
  DollarSign,
  FileText,
  Mail,
  Phone,
  User,
  ExternalLink,
  Package,
  Truck
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

import { ShipperApplication, LspApplication } from '../_lib/server/get-account-applications';
import { ReviewApplicationDialog } from './review-application-dialog';

interface ApplicationCardProps {
  application: ShipperApplication | LspApplication;
  type: 'shipper' | 'lsp';
}

export function ApplicationCard({ application, type }: ApplicationCardProps) {
  const [showReviewDialog, setShowReviewDialog] = useState(false);
  
  const status = type === 'shipper' 
    ? (application as ShipperApplication).application_status 
    : (application as LspApplication).status;
    
  const user = 'user' in application ? application.user : null;
  const pricingTier = 'pricing_tier' in application ? application.pricing_tier : null;
  const documents = application.documents || [];

  const isReviewable = ['submitted', 'documents_pending', 'under_review'].includes(status);

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  {type === 'shipper' ? (
                    <Package className="h-5 w-5" />
                  ) : (
                    <Truck className="h-5 w-5" />
                  )}
                  {application.company_name}
                </CardTitle>
                <Badge variant={type === 'shipper' ? 'default' : 'secondary'}>
                  {type === 'shipper' ? 'Shipper' : 'LSP'}
                </Badge>
                <StatusBadge status={status} />
              </div>
              <CardDescription>
                Applied {formatDistanceToNow(new Date(application.submitted_at || application.created_at), { addSuffix: true })}
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/admin/account-applications/${type}/${application.id}`}>
                  <FileText className="h-4 w-4 mr-2" />
                  View Details
                </Link>
              </Button>
              <If condition={isReviewable}>
                <Button 
                  variant="default" 
                  size="sm"
                  onClick={() => setShowReviewDialog(true)}
                >
                  Review Application
                </Button>
              </If>
            </div>
          </div>
        </CardHeader>
        
        <CardContent className="space-y-4">
          {/* Company Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Applicant</p>
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">{user?.email || 'N/A'}</span>
              </div>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Company Email</p>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">{application.company_email}</span>
              </div>
            </div>
            
            <If condition={'contact_phone' in application && (application as ShipperApplication).contact_phone}>
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Phone</p>
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">{(application as ShipperApplication).contact_phone}</span>
                </div>
              </div>
            </If>
          </div>

          {/* Pricing Tier */}
          <If condition={pricingTier}>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Selected Plan</p>
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">
                  {pricingTier?.display_name || pricingTier?.tier_name}
                </span>
                <If condition={'billing_cycle' in application}>
                  <Badge variant="outline">
                    {(application as ShipperApplication).billing_cycle === 'monthly' ? 'Monthly' : 'Annual'}
                  </Badge>
                </If>
              </div>
            </div>
          </If>

          {/* Documents Status */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">Documents</p>
            <div className="flex flex-wrap gap-2">
              <If condition={documents.length === 0}>
                <Badge variant="outline">No documents uploaded</Badge>
              </If>
              {documents.map((doc) => (
                <Badge 
                  key={doc.id} 
                  variant={
                    (doc as any).verified_status === 'verified' ? 'success' :
                    (doc as any).verified_status === 'rejected' ? 'destructive' :
                    'secondary'
                  }
                >
                  {doc.document_type.replace(/_/g, ' ')}
                </Badge>
              ))}
            </div>
          </div>

          {/* Review Information */}
          <If condition={application.reviewed_at}>
            <div className="pt-2 border-t space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Review Information</p>
              <div className="text-sm text-muted-foreground">
                Reviewed {formatDistanceToNow(new Date(application.reviewed_at!), { addSuffix: true })}
              </div>
              <If condition={(application as any).review_notes || (application as any).rejection_reason}>
                <p className="text-sm">
                  {(application as any).review_notes || (application as any).rejection_reason}
                </p>
              </If>
            </div>
          </If>
        </CardContent>
      </Card>

      <ReviewApplicationDialog
        open={showReviewDialog}
        onOpenChange={setShowReviewDialog}
        application={application}
        type={type}
      />
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config = {
    draft: { label: 'Draft', variant: 'outline' as const },
    submitted: { label: 'Submitted', variant: 'default' as const },
    documents_pending: { label: 'Documents Pending', variant: 'warning' as const },
    under_review: { label: 'Under Review', variant: 'secondary' as const },
    approved: { label: 'Approved', variant: 'success' as const },
    rejected: { label: 'Rejected', variant: 'destructive' as const },
    abandoned: { label: 'Abandoned', variant: 'outline' as const },
  };

  const { label, variant } = config[status as keyof typeof config] || config.draft;

  return <Badge variant={variant}>{label}</Badge>;
}