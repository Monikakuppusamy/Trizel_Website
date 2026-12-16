'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Trans } from '@kit/ui/trans';
import { If } from '@kit/ui/if';
import { Button } from '@kit/ui/button';
import { Building2, Mail, Phone, Globe, Calendar, MapPin, FileText, Eye } from 'lucide-react';
import { format } from 'date-fns';

import { DocumentReviewDialog } from './document-review-dialog';

interface ApplicationDetailViewProps {
  application: any;
  type: 'shipper' | 'lsp';
}

export function ApplicationDetailView({ application, type }: ApplicationDetailViewProps) {
  // Get the correct status field based on application type
  const status = type === 'shipper' ? application.application_status : application.status;
  const [selectedDocument, setSelectedDocument] = useState<any>(null);
  const [showDocumentReview, setShowDocumentReview] = useState(false);
  
  const statusColors: Record<string, string> = {
    draft: 'bg-gray-100 text-gray-800',
    submitted: 'bg-blue-100 text-blue-800',
    documents_pending: 'bg-yellow-100 text-yellow-800',
    under_review: 'bg-blue-100 text-blue-800',
    approved: 'bg-green-100 text-green-800',
    rejected: 'bg-red-100 text-red-800',
    abandoned: 'bg-gray-100 text-gray-800',
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              <Building2 className="h-8 w-8 text-muted-foreground" />
              <div>
                <CardTitle className="text-2xl">{application.company_name}</CardTitle>
                <p className="text-muted-foreground">
                  {type === 'shipper' ? 'Shipper Application' : 'LSP Application'}
                </p>
              </div>
            </div>
            <Badge className={statusColors[status] || 'bg-gray-100'}>
              {status?.replace(/_/g, ' ')}
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {/* Contact Information */}
      <Card>
        <CardHeader>
          <CardTitle>Contact Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <span>{application.company_email}</span>
            </div>
            <If condition={application.contact_phone || application.company_phone}>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <span>{application.contact_phone || application.company_phone}</span>
              </div>
            </If>
            <If condition={application.company_website}>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <a 
                  href={application.company_website} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline"
                >
                  {application.company_website}
                </a>
              </div>
            </If>
            <If condition={application.contact_address || application.company_address}>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span>{application.contact_address || application.company_address}</span>
              </div>
            </If>
          </div>
        </CardContent>
      </Card>

      {/* Company Details */}
      <Card>
        <CardHeader>
          <CardTitle>Company Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Tax ID</p>
              <p>{application.tax_id || 'Not provided'}</p>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">Registration Number</p>
              <p>{application.business_registration_number || 'Not provided'}</p>
            </div>
            <If condition={type === 'lsp'}>
              <div>
                <p className="text-sm font-medium text-muted-foreground">DOT Number</p>
                <p>{application.dot_number || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">MC Number</p>
                <p>{application.mc_number || 'Not provided'}</p>
              </div>
            </If>
          </div>

          <If condition={application.company_description}>
            <div>
              <p className="text-sm font-medium text-muted-foreground mb-2">Description</p>
              <p className="text-sm">{application.company_description}</p>
            </div>
          </If>
        </CardContent>
      </Card>

      {/* LSP Specific Details */}
      <If condition={type === 'lsp'}>
        <Card>
          <CardHeader>
            <CardTitle>Service Capabilities</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <If condition={application.service_types && application.service_types.length > 0}>
              <div>
                <p className="text-sm font-medium text-muted-foreground mb-2">Service Types</p>
                <div className="flex flex-wrap gap-2">
                  {application.service_types?.map((service: string) => (
                    <Badge key={service} variant="secondary">{service}</Badge>
                  )) || []}
                </div>
              </div>
            </If>

            <If condition={application.coverage_regions && application.coverage_regions.length > 0}>
              <div>
                <p className="text-sm font-medium text-muted-foreground mb-2">Coverage Regions</p>
                <div className="flex flex-wrap gap-2">
                  {application.coverage_regions?.map((region: string) => (
                    <Badge key={region} variant="outline">{region}</Badge>
                  )) || []}
                </div>
              </div>
            </If>

            <If condition={application.certifications && application.certifications.length > 0}>
              <div>
                <p className="text-sm font-medium text-muted-foreground mb-2">Certifications</p>
                <div className="flex flex-wrap gap-2">
                  {application.certifications?.map((cert: string) => (
                    <Badge key={cert} variant="default">{cert}</Badge>
                  )) || []}
                </div>
              </div>
            </If>
          </CardContent>
        </Card>
      </If>

      {/* Pricing Tier */}
      <If condition={application.pricing_tier}>
        <Card>
          <CardHeader>
            <CardTitle>Selected Pricing Tier</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">{application.pricing_tier.display_name}</p>
                <p className="text-sm text-muted-foreground">
                  ${application.pricing_tier.monthly_price}/month
                </p>
              </div>
              <If condition={application.billing_cycle}>
                <Badge variant="outline">
                  {application.billing_cycle === 'annual' ? 'Annual' : 'Monthly'} Billing
                </Badge>
              </If>
            </div>
          </CardContent>
        </Card>
      </If>

      {/* Documents */}
      <If condition={application.documents && application.documents.length > 0}>
        <Card>
          <CardHeader>
            <CardTitle>Uploaded Documents</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {application.documents.map((doc: any) => (
                <div key={doc.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex items-center gap-3">
                    <FileText className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="font-medium text-sm">{doc.document_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {doc.document_type.replace(/_/g, ' ')} • {doc.file_name}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={
                      doc.status === 'verified' ? 'default' :
                      doc.status === 'rejected' ? 'destructive' :
                      'secondary'
                    }>
                      {doc.status}
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedDocument(doc);
                        setShowDocumentReview(true);
                      }}
                    >
                      <Eye className="h-4 w-4" />
                      Review
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </If>

      {/* Metadata */}
      <Card>
        <CardHeader>
          <CardTitle>Application Details</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Submitted</p>
              <p className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                {format(new Date(application.created_at), 'PPP')}
              </p>
            </div>
            <If condition={application.updated_at}>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Last Updated</p>
                <p className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  {format(new Date(application.updated_at), 'PPP')}
                </p>
              </div>
            </If>
            <If condition={application.reviewed_at}>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Reviewed</p>
                <p className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  {format(new Date(application.reviewed_at), 'PPP')}
                </p>
              </div>
            </If>
            <If condition={application.reviewer_notes}>
              <div className="md:col-span-2">
                <p className="text-sm font-medium text-muted-foreground">Review Notes</p>
                <p className="text-sm mt-1">{application.reviewer_notes}</p>
              </div>
            </If>
          </div>
        </CardContent>
      </Card>

      {/* Document Review Dialog */}
      <If condition={selectedDocument && showDocumentReview}>
        <DocumentReviewDialog
          open={showDocumentReview}
          onOpenChange={setShowDocumentReview}
          document={selectedDocument}
        />
      </If>
    </div>
  );
}