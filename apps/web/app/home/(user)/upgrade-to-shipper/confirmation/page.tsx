import Link from 'next/link';
import { CheckCircle, Clock, FileText, ArrowRight } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { Separator } from '@kit/ui/separator';

import { withI18n } from '~/lib/i18n/with-i18n';

export const metadata = {
  title: 'Application Submitted',
};

function ConfirmationPage() {
  return (
    <>
      <PageHeader
        title={<Trans i18nKey="Application Submitted Successfully" />}
        description={
          <Trans i18nKey="Your shipper account application is under review" />
        }
      />

      <PageBody>
        <div className="max-w-2xl mx-auto space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
                  <CheckCircle className="h-6 w-6 text-green-600" />
                </div>
                <div>
                  <CardTitle>Thank you for your application!</CardTitle>
                  <CardDescription>
                    We&apos;ve received your shipper account application
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <h3 className="font-medium">What happens next?</h3>
                
                <div className="space-y-4">
                  <div className="flex gap-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-medium">
                      1
                    </div>
                    <div className="flex-1 space-y-1">
                      <p className="font-medium">Application Review</p>
                      <p className="text-sm text-muted-foreground">
                        Our team will review your application and verify your business details
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-medium">
                      2
                    </div>
                    <div className="flex-1 space-y-1">
                      <p className="font-medium">Document Verification</p>
                      <p className="text-sm text-muted-foreground">
                        We&apos;ll contact you if we need additional documents for KYC compliance
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-medium">
                      3
                    </div>
                    <div className="flex-1 space-y-1">
                      <p className="font-medium">Account Activation</p>
                      <p className="text-sm text-muted-foreground">
                        Once approved, you&apos;ll receive an email with next steps to activate your account
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="rounded-lg bg-muted/50 p-4">
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-medium text-sm">Expected Review Time</p>
                    <p className="text-sm text-muted-foreground">
                      Most applications are reviewed within 1-2 business days. We&apos;ll notify you via email once a decision is made.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-4">
                <Button variant="outline" asChild>
                  <Link href="/home">
                    Return to Dashboard
                  </Link>
                </Button>
                <Button variant="ghost" asChild>
                  <Link href="/docs/shipper-onboarding">
                    <FileText className="mr-2 h-4 w-4" />
                    View Onboarding Guide
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-primary/5 border-primary/20">
            <CardHeader>
              <CardTitle className="text-lg">While you wait...</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-4">
                Prepare for your shipper account by gathering these documents:
              </p>
              <ul className="space-y-2 text-sm">
                <li className="flex items-start gap-2">
                  <span className="text-primary mt-1">•</span>
                  <span>Recent invoices from your current logistics providers</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-primary mt-1">•</span>
                  <span>List of shipping lanes and volumes</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-primary mt-1">•</span>
                  <span>Preferred payment terms and billing contacts</span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ConfirmationPage);