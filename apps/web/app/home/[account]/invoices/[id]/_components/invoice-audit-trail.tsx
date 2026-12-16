import { getInvoiceAuditTrail } from '../../_lib/server/invoice-audit-trail';
import { InvoiceAuditTrailClient } from './invoice-audit-trail-client';

interface InvoiceAuditTrailProps {
  invoiceId: string;
  accountId: string;
}

export async function InvoiceAuditTrail({ invoiceId, accountId }: InvoiceAuditTrailProps) {
  const auditTrail = await getInvoiceAuditTrail(invoiceId, accountId);

  return (
    <InvoiceAuditTrailClient 
      invoiceId={invoiceId}
      accountId={accountId}
      initialAuditTrail={auditTrail}
    />
  );
}
