export interface Invoice {
  id: string;
  amount: number;
  currency: string;
  parent_invoice_id: string | null;
  subcontractor_account_id: string | null;
  markup_percentage: number | null;
  markup_type: 'percentage' | 'fixed' | null;
}

export interface InvoiceChainNode {
  invoice: Invoice;
  level: number;
  parent: InvoiceChainNode | null;
}

export interface InvoiceMarkupCalculation {
  baseAmount: number;
  markupAmount: number;
  totalAmount: number;
}

export function calculateInvoiceChainMarkup(
  parentInvoice: Invoice,
  markupValue: number,
  markupType: 'percentage' | 'fixed'
): InvoiceMarkupCalculation {
  const baseAmount = parentInvoice.amount;
  let markupAmount: number;

  if (markupType === 'percentage') {
    markupAmount = baseAmount * (markupValue / 100);
  } else {
    markupAmount = markupValue;
  }

  return {
    baseAmount,
    markupAmount,
    totalAmount: baseAmount + markupAmount,
  };
}

export function buildInvoiceChain(
  invoices: Invoice[],
  targetInvoiceId: string
): InvoiceChainNode | null {
  const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));
  const targetInvoice = invoiceMap.get(targetInvoiceId);

  if (!targetInvoice) {
    return null;
  }

  function buildNode(invoice: Invoice, level: number): InvoiceChainNode {
    let parent: InvoiceChainNode | null = null;

    if (invoice.parent_invoice_id) {
      const parentInvoice = invoiceMap.get(invoice.parent_invoice_id);
      if (parentInvoice) {
        parent = buildNode(parentInvoice, level - 1);
      }
    }

    return {
      invoice,
      level,
      parent,
    };
  }

  // Count levels from root
  let currentInvoice = targetInvoice;
  let level = 0;
  const visited = new Set<string>();

  while (currentInvoice.parent_invoice_id) {
    if (visited.has(currentInvoice.id)) {
      break; // Circular reference
    }
    visited.add(currentInvoice.id);
    
    const parent = invoiceMap.get(currentInvoice.parent_invoice_id);
    if (!parent) break;
    
    currentInvoice = parent;
    level++;
  }

  return buildNode(targetInvoice, level);
}

export function calculateTotalMarkupInChain(chain: InvoiceChainNode): number {
  let totalMarkup = 0;
  let current: InvoiceChainNode | null = chain;

  while (current) {
    if (current.parent && current.invoice.markup_percentage !== null && current.invoice.markup_type) {
      const parentAmount = current.parent.invoice.amount;
      
      if (current.invoice.markup_type === 'percentage') {
        totalMarkup += parentAmount * (current.invoice.markup_percentage / 100);
      } else {
        totalMarkup += current.invoice.markup_percentage;
      }
    }
    
    current = current.parent;
  }

  return totalMarkup;
}

export function validateInvoiceChain(invoices: Invoice[]): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));

  // Check for circular references
  for (const invoice of invoices) {
    const visited = new Set<string>();
    let current = invoice;

    while (current.parent_invoice_id) {
      if (visited.has(current.id)) {
        errors.push('Circular reference detected in invoice chain');
        break;
      }
      visited.add(current.id);

      const parent = invoiceMap.get(current.parent_invoice_id);
      if (!parent) {
        errors.push(`Parent invoice ${current.parent_invoice_id} not found for invoice ${current.id}`);
        break;
      }
      current = parent;
    }
  }

  // Validate markup calculations
  for (const invoice of invoices) {
    if (invoice.parent_invoice_id && invoice.markup_percentage !== null && invoice.markup_type) {
      const parent = invoiceMap.get(invoice.parent_invoice_id);
      if (parent) {
        const calculation = calculateInvoiceChainMarkup(
          parent,
          invoice.markup_percentage,
          invoice.markup_type
        );

        if (Math.abs(calculation.totalAmount - invoice.amount) > 0.01) {
          errors.push(
            `Amount mismatch for invoice ${invoice.id}: expected ${calculation.totalAmount}, got ${invoice.amount}`
          );
        }
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

export function getInvoiceChainDepth(chain: InvoiceChainNode): number {
  return chain.level;
}