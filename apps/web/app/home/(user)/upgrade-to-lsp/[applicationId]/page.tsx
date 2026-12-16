import { notFound } from 'next/navigation';
import Link from 'next/link';

import { ArrowLeft } from 'lucide-react';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { Button } from '@kit/ui/button';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';

import { withI18n } from '~/lib/i18n/with-i18n';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export const metadata = {
  title: 'LSP Account Application',
};

interface ApplicationPageProps {
  params: Promise<{ applicationId: string }>;
}

async function ApplicationPage({ params }: ApplicationPageProps) {
  const { applicationId } = await params;
  const client = getSupabaseServerClient();
  
  const { data: application, error } = await client
    .from('lsp_account_applications')
    .select('*')
    .eq('id', applicationId)
    .single();

  if (error || !application) {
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
            <Trans i18nKey="LSP Account Application" />
          </div>
        }
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <div className="space-y-8">
          {/* Application Status */}
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold mb-4">Application Status</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-sm text-muted-foreground">Company Name</p>
                <p className="font-medium">{application.company_name}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Status</p>
                <p className="font-medium capitalize">{application.status?.replace('_', ' ')}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Application Type</p>
                <p className="font-medium">LSP (Logistics Service Provider)</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Submitted On</p>
                <p className="font-medium">
                  {new Date(application.created_at!).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>
          
          {/* Status-specific messages */}
          {application.status === 'pending' && (
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950 p-4">
              <h4 className="font-medium text-blue-900 dark:text-blue-100 mb-2">Application Under Review</h4>
              <p className="text-sm text-blue-800 dark:text-blue-200">
                Your LSP account application is being reviewed by our team. This typically takes 2-3 business days.
              </p>
            </div>
          )}
          
          {application.status === 'approved' && (
            <div className="rounded-lg bg-green-50 dark:bg-green-950 p-4">
              <h4 className="font-medium text-green-900 dark:text-green-100 mb-2">Application Approved!</h4>
              <p className="text-sm text-green-800 dark:text-green-200">
                Congratulations! Your LSP account has been approved. You can now access all LSP features.
              </p>
            </div>
          )}
          
          {application.status === 'rejected' && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950 p-4">
              <h4 className="font-medium text-red-900 dark:text-red-100 mb-2">Application Rejected</h4>
              <p className="text-sm text-red-800 dark:text-red-200">
                Unfortunately, your application was not approved. Please contact support for more information.
              </p>
            </div>
          )}
          
          {/* Application Details */}
          <div className="rounded-lg border p-6">
            <h3 className="font-semibold mb-4">Application Details</h3>
            <div className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground">Company Description</p>
                <p className="mt-1">{(application as any).company_description}</p>
              </div>
              {(application as any).services_offered && (
                <div>
                  <p className="text-sm text-muted-foreground">Services Offered</p>
                  <p className="mt-1">{(application as any).services_offered}</p>
                </div>
              )}
            </div>
          </div>
          
          {/* What happens next info */}
          <div className="rounded-lg bg-muted p-4">
            <h4 className="font-medium mb-2">What happens next?</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>• Our team will review your application within 2-3 business days</li>
              <li>• We may contact you if we need additional information</li>
              <li>• You&apos;ll receive an email notification once your application is reviewed</li>
              <li>• Once approved, you&apos;ll have access to all LSP features and tools</li>
            </ul>
          </div>
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ApplicationPage);