'use client';

import {
  CheckCircle,
  Clock,
  FileText,
  AlertCircle,
  XCircle,
} from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';

interface ApplicationStatusProps {
  application: {
    application_status?: string;
    company_name: string;
    submitted_at?: string;
    rejection_reason?: string;
    pricing_tier?: {
      display_name: string;
    };
  };
}

export function ApplicationStatus({ application }: ApplicationStatusProps) {
  const getStatusInfo = (status?: string) => {
    switch (status) {
      case 'draft':
        return {
          label: 'Draft',
          variant: 'secondary' as const,
          icon: FileText,
          color: 'text-gray-500',
        };
      case 'submitted':
        return {
          label: 'Submitted',
          variant: 'default' as const,
          icon: Clock,
          color: 'text-blue-500',
        };
      case 'documents_pending':
        return {
          label: 'Documents Required',
          variant: 'warning' as const,
          icon: AlertCircle,
          color: 'text-yellow-500',
        };
      case 'under_review':
        return {
          label: 'Under Review',
          variant: 'default' as const,
          icon: Clock,
          color: 'text-blue-500',
        };
      case 'approved':
        return {
          label: 'Approved',
          variant: 'success' as const,
          icon: CheckCircle,
          color: 'text-green-500',
        };
      case 'rejected':
        return {
          label: 'Rejected',
          variant: 'destructive' as const,
          icon: XCircle,
          color: 'text-red-500',
        };
      default:
        return {
          label: 'Unknown',
          variant: 'secondary' as const,
          icon: FileText,
          color: 'text-gray-500',
        };
    }
  };

  const statusInfo = getStatusInfo(application.application_status);
  const StatusIcon = statusInfo.icon;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Application Status</CardTitle>
          <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <StatusIcon className={`h-8 w-8 ${statusInfo.color}`} />
            <div>
              <p className="font-medium">{application.company_name}</p>
              <p className="text-sm text-muted-foreground">
                {application.pricing_tier?.display_name} Plan
              </p>
            </div>
          </div>

          {application.submitted_at && (
            <div className="text-sm text-muted-foreground">
              Submitted on{' '}
              {new Date(application.submitted_at).toLocaleDateString()}
            </div>
          )}

          {application.rejection_reason && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Application Rejected</AlertTitle>
              <AlertDescription>
                {application.rejection_reason}
              </AlertDescription>
            </Alert>
          )}

          {application.application_status === 'documents_pending' && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Documents Required</AlertTitle>
              <AlertDescription>
                Please upload the required documents below to continue with your
                application.
              </AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}