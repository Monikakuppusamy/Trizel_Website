import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUser } from '@kit/supabase/require-user';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../../_components/team-account-layout-page-header';
import { getContainerDetail } from '../../_lib/server/container-queries';
import { getDocumentsByEntity, getParentHblDocuments } from '../../_lib/server/document-queries';
import type { DocumentRow } from '../../[shipmentId]/_components/documents-section';
import { ContainerDetail } from './_components/container-detail';

interface ContainerDetailPageProps {
  params: Promise<{ account: string; containerId: string }>;
}

export async function generateMetadata() {
  return {
    title: 'Container Detail',
  };
}

async function ContainerDetailPage({ params }: ContainerDetailPageProps) {
  const { account: accountSlug, containerId } = await params;

  const client = getSupabaseServerClient();

  // Fetch account by slug to get account.id and account_type
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  // Get the current user for permission check
  const userResult = await requireUser(client);

  // First: fetch container detail (needed before document fetches to get shipment_id)
  const container = await getContainerDetail(containerId, account.id);

  // Second parallel batch: membership + both document sets
  const [membershipResult, containerDocsResult, hblDocsResult] = await Promise.all([
    userResult.data
      ? client
          .from('accounts_memberships')
          .select('account_role')
          .eq('user_id', userResult.data.id)
          .eq('account_id', account.id)
          .single()
      : Promise.resolve({ data: null, error: null }),
    getDocumentsByEntity(client, 'container', containerId),
    getParentHblDocuments(client, container.shipment_id),
  ]);

  // Extract document arrays with non-fatal error handling
  const containerDocuments: DocumentRow[] = containerDocsResult.error
    ? []
    : (containerDocsResult.data as DocumentRow[]) ?? [];

  const hblDocuments: DocumentRow[] = hblDocsResult.error
    ? []
    : (hblDocsResult.data as DocumentRow[]) ?? [];

  // Determine edit permissions -- same logic as shipment detail page
  const userRole = membershipResult.data?.account_role ?? null;
  let canEditMilestones = false;

  if (userRole) {
    if (account.account_type === 'lsp') {
      canEditMilestones = ['owner', 'admin', 'member'].includes(userRole);
    } else {
      canEditMilestones = ['owner', 'admin'].includes(userRole);
    }
  }

  // Build hierarchy breadcrumb
  const parentHblLabel =
    container.parent_shipment.shipment_number ||
    container.parent_shipment.po_number ||
    'Shipment';

  const breadcrumbSegments: Array<{
    label: string;
    href?: string;
    className?: string;
    isCurrent?: boolean;
  }> = [
    { label: 'Home', href: `/home/${accountSlug}` },
    { label: 'Shipments', href: `/home/${accountSlug}/shipments` },
  ];

  // Add MBL segment if linked
  if (container.parent_mbl) {
    breadcrumbSegments.push({
      label: container.parent_mbl.mbl_number,
      href: `/home/${accountSlug}/shipments/mbl/${container.parent_mbl.id}`,
      className: 'font-mono text-purple-400 hover:underline',
    });
  }

  // Add HBL segment
  breadcrumbSegments.push({
    label: parentHblLabel,
    href: `/home/${accountSlug}/shipments/${container.shipment_id}`,
    className: 'text-blue-400 hover:underline',
  });

  // Current container segment
  breadcrumbSegments.push({
    label: container.container_number,
    isCurrent: true,
  });

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={container.container_number}
        description={
          <nav aria-label="Breadcrumb">
            <ol className="text-muted-foreground flex items-center gap-1.5 text-sm">
              {breadcrumbSegments.map((seg, idx) => (
                <li key={seg.label} className="flex items-center gap-1.5">
                  {idx > 0 && <span>/</span>}
                  {seg.isCurrent ? (
                    <span className="text-foreground font-medium">
                      {seg.label}
                    </span>
                  ) : seg.href ? (
                    <Link
                      href={seg.href}
                      className={seg.className ?? 'hover:text-foreground'}
                    >
                      {seg.label}
                    </Link>
                  ) : (
                    <span>{seg.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        }
      />

      <PageBody>
        <div className="space-y-6">
          {/* Back navigation to parent HBL */}
          <Link
            href={`/home/${accountSlug}/shipments/${container.shipment_id}`}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
            data-test="back-to-hbl"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to {parentHblLabel}
          </Link>

          {/* Container detail component */}
          <ContainerDetail
            container={container}
            accountId={account.id}
            accountSlug={accountSlug}
            canEditMilestones={canEditMilestones}
            containerDocuments={containerDocuments}
            hblDocuments={hblDocuments}
          />
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ContainerDetailPage);
