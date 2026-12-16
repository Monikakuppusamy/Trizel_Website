'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { assertInvoiceAccess } from '~/lib/server/assert-access';
import { getInvoiceById } from '../../../_lib/server/invoice-queries';

export async function exportInvoiceToPDF(invoiceId: string, accountId: string) {
  // TRZ-314: a server action any browser can call. Signed in, and the caller's own session reads the invoice, before
  // getInvoiceById enriches its audit trail with user names through the service-role client.
  await assertInvoiceAccess(invoiceId, accountId);

  // Get invoice data
  const invoice = await getInvoiceById(invoiceId, accountId);
  
  // Generate HTML content for PDF
  const html = generateInvoiceHTML(invoice);
  
  // For now, return the HTML. In production, you would use a PDF generation service
  // like Puppeteer, wkhtmltopdf, or a third-party API
  return {
    html,
    invoice
  };
}

function generateInvoiceHTML(invoice: any) {
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: invoice.currency?.currency_code || 'USD',
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  // Get rate card info from validation
  const lineItemValidations = invoice.validation_summary?.line_item_validations;
  let rateCardInfo = null;
  
  // Extract rate card info from the first line item that has a matched rate card
  if (lineItemValidations && Array.isArray(lineItemValidations)) {
    for (const validation of lineItemValidations) {
      if (validation.matched_rate_card) {
        rateCardInfo = validation.matched_rate_card;
        break;
      }
    }
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Invoice ${invoice.invoice_number}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #1a1a1a;
      line-height: 1.6;
      background: white;
    }
    
    .container {
      max-width: 800px;
      margin: 0 auto;
      padding: 40px;
    }
    
    .header {
      display: flex;
      justify-content: space-between;
      align-items: start;
      margin-bottom: 40px;
      padding-bottom: 20px;
      border-bottom: 2px solid #e5e7eb;
    }
    
    .logo {
      font-size: 24px;
      font-weight: bold;
      color: #3b82f6;
    }
    
    .invoice-title {
      text-align: right;
    }
    
    .invoice-title h1 {
      font-size: 32px;
      color: #1e293b;
      margin-bottom: 8px;
    }
    
    .invoice-number {
      font-size: 18px;
      color: #64748b;
    }
    
    .status-badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 9999px;
      font-size: 14px;
      font-weight: 500;
      margin-top: 8px;
      background: #dbeafe;
      color: #1e40af;
    }
    
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      margin-bottom: 40px;
    }
    
    .info-section h3 {
      font-size: 14px;
      text-transform: uppercase;
      color: #64748b;
      margin-bottom: 12px;
      letter-spacing: 0.5px;
    }
    
    .info-section p {
      margin-bottom: 4px;
      color: #1e293b;
    }
    
    .info-section .highlight {
      font-size: 20px;
      font-weight: 600;
      color: #1e293b;
    }
    
    .summary-cards {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      margin-bottom: 40px;
    }
    
    .summary-card {
      padding: 20px;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }
    
    .summary-card.primary {
      background: #dbeafe;
      border-color: #93c5fd;
    }
    
    .summary-card.success {
      background: #d1fae5;
      border-color: #86efac;
    }
    
    .summary-card.warning {
      background: #fee2e2;
      border-color: #fca5a5;
    }
    
    .summary-card h4 {
      font-size: 14px;
      color: #64748b;
      margin-bottom: 4px;
    }
    
    .summary-card .amount {
      font-size: 24px;
      font-weight: 700;
    }
    
    .summary-card .subtitle {
      font-size: 12px;
      color: #64748b;
      margin-top: 4px;
    }
    
    .line-items {
      margin-bottom: 40px;
    }
    
    .line-items h2 {
      font-size: 20px;
      margin-bottom: 20px;
      color: #1e293b;
    }
    
    table {
      width: 100%;
      border-collapse: collapse;
    }
    
    th {
      text-align: left;
      padding: 12px;
      font-size: 12px;
      text-transform: uppercase;
      color: #64748b;
      border-bottom: 2px solid #e5e7eb;
      letter-spacing: 0.5px;
    }
    
    td {
      padding: 16px 12px;
      border-bottom: 1px solid #f1f5f9;
    }
    
    .text-right {
      text-align: right;
    }
    
    .font-medium {
      font-weight: 500;
    }
    
    .totals {
      margin-top: 20px;
      padding-top: 20px;
      border-top: 2px solid #e5e7eb;
    }
    
    .total-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
    }
    
    .total-row.grand-total {
      font-size: 20px;
      font-weight: 700;
      color: #1e293b;
      padding-top: 16px;
      border-top: 1px solid #e5e7eb;
    }
    
    .footer {
      margin-top: 60px;
      padding-top: 20px;
      border-top: 1px solid #e5e7eb;
      text-align: center;
      color: #64748b;
      font-size: 14px;
    }
    
    .validation-info {
      margin-top: 20px;
      padding: 16px;
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      border-radius: 8px;
      font-size: 14px;
    }
    
    .validation-info strong {
      color: #0369a1;
    }
    
    @media print {
      body {
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="header">
      <div>
        <div class="logo">Trizel</div>
        <p style="color: #64748b; margin-top: 4px;">Freight Invoice Management</p>
      </div>
      <div class="invoice-title">
        <h1>INVOICE</h1>
        <div class="invoice-number">${invoice.invoice_number}</div>
        <div class="status-badge">${invoice.status.toUpperCase().replace('_', ' ')}</div>
      </div>
    </div>
    
    <!-- Invoice Info -->
    <div class="info-grid">
      <div class="info-section">
        <h3>Bill To</h3>
        <p><strong>${invoice.organization?.org_name || 'N/A'}</strong></p>
        <p>Account: ${invoice.account?.name || 'N/A'}</p>
      </div>
      
      <div class="info-section">
        <h3>Invoice Details</h3>
        <p><strong>Invoice Date:</strong> ${formatDate(invoice.invoice_date)}</p>
        <p><strong>Due Date:</strong> ${formatDate(invoice.due_date)}</p>
        <p><strong>BOL/AWB:</strong> ${invoice.bol_number || 'N/A'}</p>
        <p><strong>Carrier:</strong> ${invoice.carrier?.carrier_name || 'N/A'}</p>
      </div>
    </div>
    
    <!-- Summary Cards -->
    <div class="summary-cards">
      <div class="summary-card primary">
        <h4>Invoice Amount</h4>
        <div class="amount">${formatCurrency(invoice.total_amount || 0)}</div>
        <div class="subtitle">Total Billed</div>
      </div>
      
      <div class="summary-card success">
        <h4>Expected Amount</h4>
        <div class="amount">${formatCurrency(invoice.validation_summary?.expected_total || invoice.total_amount || 0)}</div>
        <div class="subtitle">Per Rate Card</div>
      </div>
      
      <div class="summary-card warning">
        <h4>Discrepancies</h4>
        <div class="amount">${invoice.validation_summary?.total_discrepancies || 0}</div>
        <div class="subtitle">${formatCurrency(invoice.validation_summary?.total_savings || 0)} Impact</div>
      </div>
    </div>
    
    <!-- Line Items -->
    <div class="line-items">
      <h2>Line Items</h2>
      <table>
        <thead>
          <tr>
            <th>Description</th>
            <th>Service Code</th>
            <th class="text-right">Quantity</th>
            <th class="text-right">Rate</th>
            <th class="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${invoice.invoice_line_items?.map((item: any) => `
            <tr>
              <td>
                <div class="font-medium">${item.description}</div>
                ${item.charge_code?.charge_name ? `<div style="color: #64748b; font-size: 14px;">${item.charge_code.charge_name}</div>` : ''}
              </td>
              <td>${item.charge_code?.charge_code || 'N/A'}</td>
              <td class="text-right">${item.quantity} ${item.uom || ''}</td>
              <td class="text-right">${formatCurrency(item.rate || 0)}</td>
              <td class="text-right font-medium">${formatCurrency(item.total_amount || 0)}</td>
            </tr>
          `).join('') || '<tr><td colspan="5">No line items</td></tr>'}
        </tbody>
      </table>
      
      <div class="totals">
        <div class="total-row">
          <span>Subtotal</span>
          <span>${formatCurrency(invoice.total_amount || 0)}</span>
        </div>
        <div class="total-row grand-total">
          <span>Total Due</span>
          <span>${formatCurrency(invoice.total_amount || 0)}</span>
        </div>
      </div>
    </div>
    
    <!-- Rate Card Info -->
    ${rateCardInfo ? `
      <div class="validation-info">
        <strong>Rate Validation:</strong> This invoice was validated against rate card 
        <strong>${rateCardInfo.name || rateCardInfo.code || 'Standard Rates'}</strong>
        from carrier <strong>${rateCardInfo.carrier_name || invoice.carrier?.carrier_name || 'N/A'}</strong>.
        ${invoice.validation_summary?.total_discrepancies > 0 ? 
          `Found ${invoice.validation_summary.total_discrepancies} discrepancies with potential savings of ${formatCurrency(invoice.validation_summary.total_savings || 0)}.` :
          'No discrepancies found - all charges match the agreed rates.'
        }
      </div>
    ` : ''}
    
    <!-- Footer -->
    <div class="footer">
      <p>Generated on ${formatDate(new Date().toISOString())} by Trizel</p>
      <p style="margin-top: 8px; font-size: 12px;">This is a computer-generated document. No signature required.</p>
    </div>
  </div>
</body>
</html>
  `;
}