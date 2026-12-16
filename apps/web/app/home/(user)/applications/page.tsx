import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { PageBody, PageHeader } from '@kit/ui/page';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Trans } from '@kit/ui/trans';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { withI18n } from '~/lib/i18n/with-i18n';
import { loadUserApplications } from '../_lib/server/load-user-applications';

export const metadata = {
  title: 'My Applications',
};

async function ApplicationsPage() {
  const user = await requireUserInServerComponent();
  const { shipperApplications, lspApplications } = await loadUserApplications(user.id);

  if (!shipperApplications.length && !lspApplications.length) {
    notFound();
  }

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      draft: { variant: 'secondary' as const, label: 'Draft' },
      submitted: { variant: 'default' as const, label: 'Submitted' },
      documents_pending: { variant: 'warning' as const, label: 'Documents Required' },
      under_review: { variant: 'default' as const, label: 'Under Review' },
      approved: { variant: 'success' as const, label: 'Approved' },
      rejected: { variant: 'destructive' as const, label: 'Rejected' },
      abandoned: { variant: 'secondary' as const, label: 'Abandoned' },
    } as const;

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.draft;
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  return (
    <>
      <PageHeader
        title={<Trans i18nKey="My Applications" />}
        description={
          <Trans i18nKey="Track your account upgrade applications" />
        }
      />

      <PageBody>
        <div className="space-y-8">
          {shipperApplications.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Shipper Account Applications</CardTitle>
                <CardDescription>
                  Your applications to create shipper accounts
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company Name</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Submitted</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shipperApplications.map((app) => (
                      <TableRow key={app.id}>
                        <TableCell className="font-medium">
                          {app.company_name}
                        </TableCell>
                        <TableCell>
                          {getStatusBadge(app.application_status)}
                        </TableCell>
                        <TableCell>
                          {new Date(app.created_at!).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/home/upgrade-to-shipper/${app.id}`}>
                              View Details
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {lspApplications.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>LSP Account Applications</CardTitle>
                <CardDescription>
                  Your applications to create LSP accounts
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company Name</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Submitted</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lspApplications.map((app) => (
                      <TableRow key={app.id}>
                        <TableCell className="font-medium">
                          {app.company_name}
                        </TableCell>
                        <TableCell>
                          {getStatusBadge(app.status!)}
                        </TableCell>
                        <TableCell>
                          {new Date(app.created_at!).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/home/upgrade-to-lsp/${app.id}`}>
                              View Details
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ApplicationsPage);