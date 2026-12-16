import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { requireUser } from '@kit/supabase/require-user';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { getShipmentDetail, getShipmentContainers } from './_lib/server/shipment-detail-queries';
import { getDocumentsByEntity } from '../_lib/server/document-queries';
import {
  getCounterparties,
  getShipmentAssignmentOptions,
} from '../_lib/server/shipment-scope';
import { ShipmentDetailHeader } from './_components/shipment-detail-header';
import { ShipmentDetailTabs } from './_components/shipment-detail-tabs';
import { DocumentsSection } from './_components/documents-section';

interface ShipmentDetailPageProps {
  params: Promise<{ account: string; shipmentId: string }>;
}

// Guard: this dynamic segment must be a shipment UUID. A non-UUID value (e.g. a
// sibling static path like "mbl" resolving here) would otherwise hit the DB as
// an invalid uuid and throw — return 404 instead.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: ShipmentDetailPageProps) {
  const { shipmentId } = await params;
  // We don't refetch just for metadata — use a generic title with shipment ID prefix
  return {
    title: `Shipment Detail`,
    description: `Detailed view of shipment ${shipmentId}`,
  };
}

async function ShipmentDetailPage({ params }: ShipmentDetailPageProps) {
  const { account: accountSlug, shipmentId } = await params;

  // Defensive: avoid a DB "invalid input syntax for type uuid" crash if a
  // non-UUID lands on this route.
  if (!UUID_RE.test(shipmentId)) {
    notFound();
  }

  const client = getSupabaseServerClient();

  // Fetch account by slug to get account.id — same pattern as list page
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  // Get the current user to determine edit permissions
  const userResult = await requireUser(client);

  // Fetch shipment detail, containers, documents and membership in parallel
  const [shipment, containers, documentsResult, membershipResult] = await Promise.all([
    getShipmentDetail(shipmentId, account.id),
    getShipmentContainers(shipmentId, account.id),
    getDocumentsByEntity(client, 'hbl', shipmentId),
    userResult.data
      ? client
          .from('accounts_memberships')
          .select('account_role')
          .eq('user_id', userResult.data.id)
          .eq('account_id', account.id)
          .single()
      : Promise.resolve({ data: null, error: null }),
  ]);

  // Documents are non-fatal — render empty state if fetch fails
  const documents = documentsResult.data ?? [];

  // Enrich documents with the uploader's display name and the side that
  // uploaded them (shipper = shipment owner account; lsp = linked vendor
  // account). Names are resolved via the admin client so they show across
  // accounts (the personal account id equals the auth user id).
  const ownerAccountId = shipment.account_id;
  const viewerIsOwner = account.id === ownerAccountId;

  const uploaderIds = [
    ...new Set(
      documents.map((d) => d.uploaded_by).filter(Boolean) as string[],
    ),
  ];

  const uploaderNameById = new Map<string, string>();

  if (uploaderIds.length > 0) {
    const admin = getSupabaseServerAdminClient();
    const { data: uploaders } = await admin
      .from('accounts')
      .select('id, name, email')
      .in('id', uploaderIds)
      .eq('is_personal_account', true);

    for (const u of uploaders ?? []) {
      uploaderNameById.set(u.id, u.name || u.email || 'Unknown user');
    }
  }

  const enrichedDocuments = documents.map((d) => ({
    ...d,
    uploaded_by_name: d.uploaded_by
      ? (uploaderNameById.get(d.uploaded_by) ?? 'Unknown user')
      : 'Unknown user',
    uploaded_by_side: (d.account_id === ownerAccountId
      ? 'shipper'
      : 'lsp') as 'shipper' | 'lsp',
  }));

  // Hide the entry entirely from the LSP (non-owner) side when a shipper-uploaded
  // document is marked not-visible-to-LSP. RLS already excludes these for a
  // separate LSP account; this is defence-in-depth so a hidden document never
  // surfaces (not even as a "Hidden from LSP" row) when viewed as the LSP.
  const visibleDocuments = viewerIsOwner
    ? enrichedDocuments
    : enrichedDocuments.filter(
        (d) => !(d.uploaded_by_side === 'shipper' && d.visible_to_lsp === false),
      );

  // Resolve the LSP this shipment is assigned to (Model 2 counterparty) for the
  // read-only "Assigned To" field. Names are resolved against the shipment OWNER
  // account via the admin client so they show for both parties, regardless of
  // cross-account RLS on accounts.
  let assignedTo: { name: string; role: 'lsp' | 'customer' } | null = null;
  // "Assigned To" options are limited to the LSPs that have a PO assigned to
  // this shipment; the field is locked once an LSP has accepted a PO.
  let assignableCounterparties: Awaited<ReturnType<typeof getCounterparties>> =
    [];
  let assignmentLockedLspName: string | null = null;
  // True only once the shipment IS the accepted LSP — then the field is locked
  // (can't reassign away). An accepted-but-unassigned shipment is NOT locked: the
  // user can still assign it to the accepted LSP.
  let assignmentIsLocked = false;
  // True when the shipment has a matched PO that isn't assigned to any LSP yet —
  // the user must assign the PO to an LSP before assigning it here.
  let assignmentNeedsPoAssignment = false;

  try {
    const admin = getSupabaseServerAdminClient();
    const counterparties = await getCounterparties(admin, shipment.account_id);
    if (shipment.vendor_relationship_id) {
      const match = counterparties.find(
        (c) => c.relationshipId === shipment.vendor_relationship_id,
      );
      if (match) {
        assignedTo = { name: match.counterpartyName, role: match.role };
      }
    }

    const { relationshipIds, acceptedRelationshipId, hasMatchedPo } =
      await getShipmentAssignmentOptions(admin, shipment.account_id, shipmentId);
    // When a PO is accepted, the shipment can only be that LSP; otherwise any
    // active (pending) PO-assigned LSP.
    const optionRelationshipIds = acceptedRelationshipId
      ? [acceptedRelationshipId]
      : relationshipIds;
    assignableCounterparties = counterparties.filter((c) =>
      optionRelationshipIds.includes(c.relationshipId),
    );
    if (acceptedRelationshipId) {
      assignmentLockedLspName =
        counterparties.find((c) => c.relationshipId === acceptedRelationshipId)
          ?.counterpartyName ?? null;
    }
    assignmentIsLocked =
      Boolean(acceptedRelationshipId) &&
      shipment.vendor_relationship_id === acceptedRelationshipId;
    assignmentNeedsPoAssignment =
      hasMatchedPo && relationshipIds.length === 0 && !acceptedRelationshipId;
  } catch {
    assignedTo = null; // non-fatal — field just shows "Unassigned"
  }

  // Determine if user can edit milestones based on account type and role
  const userRole = membershipResult.data?.account_role ?? null;
  let canEditMilestones = false;

  if (userRole) {
    if (account.account_type === 'lsp') {
      // LSP: Owner, Admin, and Member can edit milestones
      canEditMilestones = ['owner', 'admin', 'member'].includes(userRole);
    } else {
      // Shipper/Customer: Only Owner and Admin can edit milestones
      canEditMilestones = ['owner', 'admin'].includes(userRole);
    }
  }

  // A cancelled (voided) shipment is read-only for everyone (Section 6). Hide all
  // edit affordances so users aren't offered actions the server will reject.
  const isCancelled = shipment.status === 'cancelled';
  if (isCancelled) {
    canEditMilestones = false;
  }

  // Only the shipper (owner) side with owner/admin role may toggle per-document
  // LSP visibility for documents its own account uploaded.
  const canManageDocVisibility =
    viewerIsOwner && ['owner', 'admin'].includes(userRole ?? '');

  // Removing a container is admin/owner only (mirrors the shipment_containers
  // delete RLS) and only from the owner side; cancelled shipments are read-only.
  const canDeleteContainers =
    viewerIsOwner && ['owner', 'admin'].includes(userRole ?? '') && !isCancelled;

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={
          shipment.po_link_status === 'matched' || shipment.po_number
            ? `PO ${shipment.po_number}`
            : `Shipment ${shipment.shipment_number ?? '(no reference)'}`
        }
        description={
          shipment.master_bill_id && shipment.mbl_number ? (
            <nav aria-label="Breadcrumb">
              <ol className="text-muted-foreground flex items-center gap-1.5 text-sm">
                <li>
                  <Link
                    href={`/home/${accountSlug}`}
                    className="hover:text-foreground"
                  >
                    Home
                  </Link>
                </li>
                <li>/</li>
                <li>
                  <Link
                    href={`/home/${accountSlug}/shipments`}
                    className="hover:text-foreground"
                  >
                    Shipments
                  </Link>
                </li>
                <li>/</li>
                <li className="font-mono">{shipment.mbl_number}</li>
                <li>/</li>
                <li className="text-foreground font-medium">
                  {shipment.shipment_number || shipment.po_number}
                </li>
              </ol>
            </nav>
          ) : (
            <AppBreadcrumbs />
          )
        }
      />

      <PageBody>
        <div className="space-y-6 pb-10">
          {/* Back navigation */}
          <Link
            href={`/home/${accountSlug}/shipments`}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
            data-test="back-to-shipments"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Shipments
          </Link>

          {/* Header card (ends with the collapsible Containers section) */}
          <ShipmentDetailHeader
            shipment={shipment}
            containers={containers}
            accountId={account.id}
            canEdit={canEditMilestones}
            accountSlug={accountSlug}
            assignedTo={assignedTo}
            counterparties={assignableCounterparties}
            currentVendorRelationshipId={shipment.vendor_relationship_id ?? null}
            assignmentLockedLspName={assignmentLockedLspName}
            assignmentIsLocked={assignmentIsLocked}
            assignmentNeedsPoAssignment={assignmentNeedsPoAssignment}
            canDeleteContainers={canDeleteContainers}
          />

          {/* Documents section — placed directly under the Containers section */}
          <DocumentsSection
            documents={visibleDocuments}
            accountId={account.id}
            entityId={shipmentId}
            canUpload={!isCancelled}
            viewerIsOwner={viewerIsOwner}
            canManageVisibility={canManageDocVisibility}
          />

          {/* Tabs: Timeline (default), ETA History, Audit Log */}
          <ShipmentDetailTabs
            shipment={shipment}
            accountId={account.id}
            accountSlug={accountSlug}
            canEditMilestones={canEditMilestones}
          />
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ShipmentDetailPage);
