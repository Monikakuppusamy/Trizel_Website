// Test script to preview the email template
// Run with: npx tsx test-email-template.ts

import { renderInvoiceApprovalEmail } from '@kit/email-templates';

async function testEmailTemplate() {
  const { html, subject } = await renderInvoiceApprovalEmail({
    approverEmail: 'john.doe@example.com',
    approverName: 'John Doe',
    invoiceNumber: 'INV-2024-001',
    invoiceAmount: 15000,
    currency: 'USD',
    approvalType: 'discrepancy_resolution',
    message: 'Please review the freight charges. There seems to be a discrepancy in the fuel surcharge.',
    magicLink: 'https://trizel.ai/approve?token=abc123',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    requesterName: 'Jane Smith',
    requesterEmail: 'jane@acmecorp.com',
    accountName: 'Acme Corporation',
    productName: 'Trizel AI',
    language: 'en'
  });

  console.log('Subject:', subject);
  console.log('\n--- EMAIL HTML ---\n');
  console.log(html);
  
  // Write to file for easier preview
  const fs = await import('fs');
  fs.writeFileSync('test-email-preview.html', html);
  console.log('\nEmail preview saved to test-email-preview.html');
}

testEmailTemplate().catch(console.error);