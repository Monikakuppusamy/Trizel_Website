import { notFound } from 'next/navigation';
import Link from 'next/link';

import { ArrowLeft } from 'lucide-react';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { Button } from '@kit/ui/button';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';

import { withI18n } from '~/lib/i18n/with-i18n';
import { loadApplicationData } from '../_lib/server/load-application-data';
import { ApplicationDocuments } from './_components/application-documents';
import { ApplicationStatus } from './_components/application-status';

export const metadata = {
  title: 'Shipper Account Application',
};

interface ApplicationPageProps {
  params: Promise<{ applicationId: string }>;
}

async function ApplicationPage({ params }: ApplicationPageProps) {
  const { applicationId } = await params;
  const application = await loadApplicationData(applicationId);

  if (!application) {
    notFound();
  }

  return (
    <>
      <PageHeader
        title={
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" asChild>
              <Link href="/home/applications">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back to applications</span>
              </Link>
            </Button>
            <Trans i18nKey="Shipper Account Application" />
          </div>
        }
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <div className="space-y-8">
          <ApplicationStatus application={application as any} />
          
          {/* Only show document upload if application is in appropriate status */}
          {['submitted', 'documents_pending', 'under_review'].includes(application.application_status || '') && (
            <div className="space-y-4">
              <ApplicationDocuments 
                applicationId={applicationId} 
                existingDocuments={application.documents as any}
              />
              
              {/* Add helper text for user guidance */}
              <div className="rounded-lg bg-muted p-4">
                <h4 className="font-medium mb-2">What happens next?</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>• Upload all required documents above</li>
                  <li>• Documents are automatically saved when you upload them</li>
                  <li>• Our team will review your application within 2-3 business days</li>
                  <li>• You&apos;ll receive an email notification once your application is reviewed</li>
                </ul>
              </div>
            </div>
          )}
          
          {/* Show message for other statuses */}
          {application.application_status === 'approved' && (
            <div className="rounded-lg bg-green-50 dark:bg-green-950 p-4">
              <h4 className="font-medium text-green-900 dark:text-green-100 mb-2">Application Approved!</h4>
              <p className="text-sm text-green-800 dark:text-green-200">
                Congratulations! Your shipper account has been approved. You can now access all shipper features.
              </p>
            </div>
          )}
          
          {application.application_status === 'rejected' && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950 p-4">
              <h4 className="font-medium text-red-900 dark:text-red-100 mb-2">Application Rejected</h4>
              <p className="text-sm text-red-800 dark:text-red-200">
                Unfortunately, your application was not approved. Please contact support for more information.
              </p>
            </div>
          )}
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ApplicationPage);