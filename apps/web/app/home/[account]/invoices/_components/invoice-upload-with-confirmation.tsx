'use client';

import { useState } from 'react';
import { InvoiceUploadSection } from './invoice-upload-section';
import { ExtractionConfirmationDialog } from './extraction-confirmation-dialog';

interface InvoiceUploadWithConfirmationProps {
  accountId: string;
  accountSlug: string;
}

/**
 * Enhanced upload section that shows extraction confirmation after AI processing
 * This component wraps the upload section and adds the confirmation flow
 */
export function InvoiceUploadWithConfirmation({
  accountId,
  accountSlug,
}: InvoiceUploadWithConfirmationProps) {
  const [confirmationDialogOpen, setConfirmationDialogOpen] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  const handleShowConfirmation = (invoiceId: string) => {
    setSelectedInvoiceId(invoiceId);
    setConfirmationDialogOpen(true);
  };

  const handleConfirmSuccess = () => {
    setConfirmationDialogOpen(false);
    setSelectedInvoiceId(null);
    // Optionally refresh the invoice list or show a success message
  };

  return (
    <>
      <InvoiceUploadSection
        accountId={accountId}
        accountSlug={accountSlug}
        onUploadComplete={(files) => {
          // When upload is complete and processing finishes,
          // you can show confirmation for the first processed invoice
          const processedFile = files.find(f => f.status === 'completed' && f.invoiceId);
          if (processedFile?.invoiceId) {
            handleShowConfirmation(processedFile.invoiceId);
          }
        }}
      />

      {selectedInvoiceId && (
        <ExtractionConfirmationDialog
          open={confirmationDialogOpen}
          onOpenChange={setConfirmationDialogOpen}
          invoiceId={selectedInvoiceId}
          accountId={accountId}
          onConfirmSuccess={handleConfirmSuccess}
        />
      )}
    </>
  );
}
