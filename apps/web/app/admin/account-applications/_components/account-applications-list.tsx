import { use } from 'react';

import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@kit/ui/tabs';
import {
  Building2,
  Clock,
  FileCheck,
  FileText,
  Users,
  Package,
  DollarSign,
  Calendar
} from 'lucide-react';

import { getAccountApplications } from '../_lib/server/get-account-applications';
import { ApplicationCard } from './application-card';

export async function AccountApplicationsList() {
  const applications = await getAccountApplications();
  
  // Separate applications by status
  const pendingApplications = applications.allApplications.filter(
    app => ['submitted', 'documents_pending', 'under_review'].includes(
      'application_status' in app ? app.application_status : app.status
    )
  );
  
  const completedApplications = applications.allApplications.filter(
    app => ['approved', 'rejected'].includes(
      'application_status' in app ? app.application_status : app.status
    )
  );

  // Calculate metrics
  const metrics = {
    total: applications.allApplications.length,
    pending: pendingApplications.length,
    shipper: applications.shipperApplications.length,
    lsp: applications.lspApplications.length,
  };

  return (
    <div className="space-y-6">
      {/* Metrics Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title={<Trans i18nKey="admin:accountApplications.metrics.total" />}
          value={metrics.total}
          icon={Building2}
          description={<Trans i18nKey="admin:accountApplications.metrics.totalDescription" />}
        />
        <MetricCard
          title={<Trans i18nKey="admin:accountApplications.metrics.pending" />}
          value={metrics.pending}
          icon={Clock}
          description={<Trans i18nKey="admin:accountApplications.metrics.pendingDescription" />}
          variant="warning"
        />
        <MetricCard
          title={<Trans i18nKey="admin:accountApplications.metrics.shippers" />}
          value={metrics.shipper}
          icon={Package}
          description={<Trans i18nKey="admin:accountApplications.metrics.shipperDescription" />}
        />
        <MetricCard
          title={<Trans i18nKey="admin:accountApplications.metrics.lsps" />}
          value={metrics.lsp}
          icon={Users}
          description={<Trans i18nKey="admin:accountApplications.metrics.lspDescription" />}
        />
      </div>

      {/* Applications Tabs */}
      <Tabs defaultValue="pending" className="space-y-4">
        <TabsList>
          <TabsTrigger value="pending">
            <Trans i18nKey="admin:accountApplications.tabs.pending" />
            <If condition={metrics.pending > 0}>
              <Badge variant="default" className="ml-2">
                {metrics.pending}
              </Badge>
            </If>
          </TabsTrigger>
          <TabsTrigger value="all">
            <Trans i18nKey="admin:accountApplications.tabs.all" />
          </TabsTrigger>
          <TabsTrigger value="approved">
            <Trans i18nKey="admin:accountApplications.tabs.approved" />
          </TabsTrigger>
          <TabsTrigger value="rejected">
            <Trans i18nKey="admin:accountApplications.tabs.rejected" />
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="space-y-4">
          <If condition={pendingApplications.length === 0}>
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                <Trans i18nKey="admin:accountApplications.noPending" />
              </CardContent>
            </Card>
          </If>
          {pendingApplications.map((app) => (
            <ApplicationCard 
              key={app.id} 
              application={app}
              type={'application_status' in app ? 'shipper' : 'lsp'}
            />
          ))}
        </TabsContent>

        <TabsContent value="all" className="space-y-4">
          <If condition={applications.allApplications.length === 0}>
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                <Trans i18nKey="admin:accountApplications.noApplications" />
              </CardContent>
            </Card>
          </If>
          {applications.allApplications.map((app) => (
            <ApplicationCard 
              key={app.id} 
              application={app}
              type={'application_status' in app ? 'shipper' : 'lsp'}
            />
          ))}
        </TabsContent>

        <TabsContent value="approved" className="space-y-4">
          {applications.allApplications
            .filter(app => {
              const status = 'application_status' in app ? app.application_status : app.status;
              return status === 'approved';
            })
            .map((app) => (
              <ApplicationCard 
                key={app.id} 
                application={app}
                type={'application_status' in app ? 'shipper' : 'lsp'}
              />
            ))}
        </TabsContent>

        <TabsContent value="rejected" className="space-y-4">
          {applications.allApplications
            .filter(app => {
              const status = 'application_status' in app ? app.application_status : app.status;
              return status === 'rejected';
            })
            .map((app) => (
              <ApplicationCard 
                key={app.id} 
                application={app}
                type={'application_status' in app ? 'shipper' : 'lsp'}
              />
            ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MetricCard({
  title,
  value,
  icon: Icon,
  description,
  variant = 'default'
}: {
  title: React.ReactNode;
  value: number;
  icon: React.ElementType;
  description: React.ReactNode;
  variant?: 'default' | 'warning' | 'success' | 'destructive';
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className={`h-4 w-4 ${
          variant === 'warning' ? 'text-yellow-600' :
          variant === 'success' ? 'text-green-600' :
          variant === 'destructive' ? 'text-red-600' :
          'text-muted-foreground'
        }`} />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground mt-1">
          {description}
        </p>
      </CardContent>
    </Card>
  );
}