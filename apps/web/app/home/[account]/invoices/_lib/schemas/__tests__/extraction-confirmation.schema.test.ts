import { describe, it, expect } from 'vitest';
import {
  ExtractedDataSchema,
  ExtractedLineItemSchema,
  ConfirmExtractionSchema,
  SaveDraftSchema,
} from '../extraction-confirmation.schema';

describe('ExtractedLineItemSchema', () => {
  it('should validate a valid line item', () => {
    const validLineItem = {
      description: 'Ocean Freight',
      quantity: 2,
      rate: 1000,
      amount: 2000,
    };

    const result = ExtractedLineItemSchema.safeParse(validLineItem);
    expect(result.success).toBe(true);
  });

  it('should reject line item with missing description', () => {
    const invalidLineItem = {
      quantity: 2,
      rate: 1000,
      amount: 2000,
    };

    const result = ExtractedLineItemSchema.safeParse(invalidLineItem);
    expect(result.success).toBe(false);
  });

  it('should reject line item with negative quantity', () => {
    const invalidLineItem = {
      description: 'Ocean Freight',
      quantity: -1,
      rate: 1000,
      amount: 2000,
    };

    const result = ExtractedLineItemSchema.safeParse(invalidLineItem);
    expect(result.success).toBe(false);
  });

  it('should reject line item with negative rate', () => {
    const invalidLineItem = {
      description: 'Ocean Freight',
      quantity: 2,
      rate: -100,
      amount: 2000,
    };

    const result = ExtractedLineItemSchema.safeParse(invalidLineItem);
    expect(result.success).toBe(false);
  });
});

describe('ExtractedDataSchema', () => {
  const validExtractedData = {
    invoice_number: 'INV-2024-001',
    invoice_date: '2024-10-03',
    bol_number: 'BOL123456',
    booking_date: '2024-10-01',
    bol_date: '2024-10-02',
    carrier_name: 'Carrier XYZ',
    origin: 'Port A',
    destination: 'Port B',
    total_amount: 5000,
    currency: 'USD',
    line_items: [
      {
        description: 'Ocean Freight',
        quantity: 2,
        rate: 1000,
        amount: 2000,
      },
      {
        description: 'Documentation Fee',
        quantity: 1,
        rate: 50,
        amount: 50,
      },
    ],
  };

  it('should validate complete extracted data', () => {
    const result = ExtractedDataSchema.safeParse(validExtractedData);
    expect(result.success).toBe(true);
  });

  it('should validate extracted data with optional fields omitted', () => {
    const minimalData = {
      invoice_number: 'INV-2024-001',
      invoice_date: '2024-10-03',
      total_amount: 5000,
      currency: 'USD',
      line_items: [
        {
          description: 'Ocean Freight',
          quantity: 2,
          rate: 1000,
          amount: 2000,
        },
      ],
    };

    const result = ExtractedDataSchema.safeParse(minimalData);
    expect(result.success).toBe(true);
  });

  it('should reject data with missing invoice number', () => {
    const invalidData = { ...validExtractedData };
    delete (invalidData as any).invoice_number;

    const result = ExtractedDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('should reject data with invalid date format', () => {
    const invalidData = {
      ...validExtractedData,
      invoice_date: '10/03/2024', // Wrong format
    };

    const result = ExtractedDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('should reject data with negative total amount', () => {
    const invalidData = {
      ...validExtractedData,
      total_amount: -100,
    };

    const result = ExtractedDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('should reject data with empty line items array', () => {
    const invalidData = {
      ...validExtractedData,
      line_items: [],
    };

    const result = ExtractedDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('should reject data with missing currency', () => {
    const invalidData = { ...validExtractedData };
    delete (invalidData as any).currency;

    const result = ExtractedDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });
});

describe('ConfirmExtractionSchema', () => {
  const validConfirmation = {
    invoiceId: '123e4567-e89b-12d3-a456-426614174000',
    accountId: '123e4567-e89b-12d3-a456-426614174001',
    confirmedData: {
      invoice_number: 'INV-2024-001',
      invoice_date: '2024-10-03',
      total_amount: 5000,
      currency: 'USD',
      line_items: [
        {
          description: 'Ocean Freight',
          quantity: 2,
          rate: 1000,
          amount: 2000,
        },
      ],
    },
    isDraft: false,
  };

  it('should validate confirmation with isDraft false', () => {
    const result = ConfirmExtractionSchema.safeParse(validConfirmation);
    expect(result.success).toBe(true);
  });

  it('should validate confirmation with isDraft true', () => {
    const draftConfirmation = {
      ...validConfirmation,
      isDraft: true,
    };

    const result = ConfirmExtractionSchema.safeParse(draftConfirmation);
    expect(result.success).toBe(true);
  });

  it('should default isDraft to false when not provided', () => {
    const confirmationWithoutDraft = {
      invoiceId: '123e4567-e89b-12d3-a456-426614174000',
      accountId: '123e4567-e89b-12d3-a456-426614174001',
      confirmedData: validConfirmation.confirmedData,
    };

    const result = ConfirmExtractionSchema.safeParse(confirmationWithoutDraft);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.isDraft).toBe(false);
    }
  });

  it('should reject confirmation with invalid UUID', () => {
    const invalidConfirmation = {
      ...validConfirmation,
      invoiceId: 'not-a-valid-uuid',
    };

    const result = ConfirmExtractionSchema.safeParse(invalidConfirmation);
    expect(result.success).toBe(false);
  });

  it('should reject confirmation with invalid extracted data', () => {
    const invalidConfirmation = {
      ...validConfirmation,
      confirmedData: {
        invoice_number: 'INV-2024-001',
        // Missing required fields
      },
    };

    const result = ConfirmExtractionSchema.safeParse(invalidConfirmation);
    expect(result.success).toBe(false);
  });
});

describe('SaveDraftSchema', () => {
  it('should validate draft with partial data', () => {
    const validDraft = {
      invoiceId: '123e4567-e89b-12d3-a456-426614174000',
      accountId: '123e4567-e89b-12d3-a456-426614174001',
      draftData: {
        invoice_number: 'INV-2024-001',
        invoice_date: '2024-10-03',
        // Other fields optional for draft
      },
    };

    const result = SaveDraftSchema.safeParse(validDraft);
    expect(result.success).toBe(true);
  });

  it('should validate draft with only invoice number', () => {
    const minimalDraft = {
      invoiceId: '123e4567-e89b-12d3-a456-426614174000',
      accountId: '123e4567-e89b-12d3-a456-426614174001',
      draftData: {
        invoice_number: 'INV-2024-001',
      },
    };

    const result = SaveDraftSchema.safeParse(minimalDraft);
    expect(result.success).toBe(true);
  });

  it('should validate draft with empty draftData', () => {
    const emptyDraft = {
      invoiceId: '123e4567-e89b-12d3-a456-426614174000',
      accountId: '123e4567-e89b-12d3-a456-426614174001',
      draftData: {},
    };

    const result = SaveDraftSchema.safeParse(emptyDraft);
    expect(result.success).toBe(true);
  });

  it('should reject draft with invalid UUID', () => {
    const invalidDraft = {
      invoiceId: 'invalid-uuid',
      accountId: '123e4567-e89b-12d3-a456-426614174001',
      draftData: {},
    };

    const result = SaveDraftSchema.safeParse(invalidDraft);
    expect(result.success).toBe(false);
  });
});
