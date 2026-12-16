'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';
import { assertAccountPermission } from '~/lib/server/assert-access';

// Schema for CSV invoice data
const InvoiceCsvRowSchema = z.object({
  invoice_number: z.string().min(1),
  bol_number: z.string().min(1),
  carrier_name: z.string().min(1),
  invoice_date: z.string().min(1),
  status: z.string().default('received'),
  currency_code: z.string().default('USD'),
  origin_location: z.string().optional(),
  port_of_loading: z.string().optional(),
  port_of_discharge: z.string().optional(),
  delivery_location: z.string().optional(),
  line_number: z.string(),
  charge_code: z.string().optional(),
  charge_name: z.string(),
  description: z.string().optional(),
  quantity: z.string(),
  unit_rate: z.string(),
  total_amount: z.string(),
  unit_of_measurement: z.string().optional(),
  segment: z.string().optional(),
});

const UploadInvoicesCsvSchema = z.object({
  accountId: z.string().uuid(),
  invoices: z.array(InvoiceCsvRowSchema),
});

export const uploadInvoicesCsvAction = enhanceAction(
  async function (data, user) {
    // TRZ-314: the service-role client below writes invoices into data.accountId, so the caller must hold invoices.process
    // on it, the permission the normal invoice upload asks for (upload-actions.ts), not merely a role.
    await assertAccountPermission(data.accountId, 'invoices.process');

    const logger = await getLogger();
    const client = getSupabaseServerAdminClient();
    
    const ctx = {
      name: 'csv-upload.invoices',
      accountId: data.accountId,
      userId: user.id,
      invoiceCount: data.invoices.length,
    };

    logger.info(ctx, 'Starting CSV invoice upload');

    try {
      // Group invoices by invoice number
      const groupedInvoices = data.invoices.reduce((acc, row) => {
        if (!acc[row.invoice_number]) {
          acc[row.invoice_number] = {
            header: {
              invoice_number: row.invoice_number,
              bol_number: row.bol_number,
              carrier_name: row.carrier_name,
              invoice_date: row.invoice_date,
              status: row.status,
              currency_code: row.currency_code,
            },
            lines: [],
          };
        }
        acc[row.invoice_number]!.lines.push(row);
        return acc;
      }, {} as Record<string, { header: any; lines: any[] }>);

      // Get carrier IDs
      const carrierNames = [...new Set(data.invoices.map(inv => inv.carrier_name))];
      const { data: carriers, error: carrierError } = await client
        .from('carriers')
        .select('id, carrier_name')
        .in('carrier_name', carrierNames);

      if (carrierError) {
        logger.error({ ...ctx, error: carrierError }, 'Failed to fetch carriers');
        throw carrierError;
      }

      const carrierMap = new Map(carriers?.map(c => [c.carrier_name, c.id]) || []);

      // Get currency IDs
      const currencyCodes = [...new Set(data.invoices.map(inv => inv.currency_code || 'USD'))];
      const { data: currencies, error: currencyError } = await client
        .from('currencies')
        .select('id, currency_code')
        .in('currency_code', currencyCodes);

      if (currencyError) {
        logger.error({ ...ctx, error: currencyError }, 'Failed to fetch currencies');
        throw currencyError;
      }

      const currencyMap = new Map(currencies?.map(c => [c.currency_code, c.id]) || []);

      // Get charge codes if specified
      const chargeCodes = [...new Set(data.invoices.map(inv => inv.charge_code).filter(Boolean))];
      let chargeCodeMap = new Map<string, string>();
      
      if (chargeCodes.length > 0) {
        const { data: codes, error: codeError } = await client
          .from('charge_codes')
          .select('id, charge_code')
          .in('charge_code', chargeCodes.map(c => parseInt(c as string)));

        if (codeError) {
          logger.error({ ...ctx, error: codeError }, 'Failed to fetch charge codes');
        } else {
          chargeCodeMap = new Map(codes?.map(c => [c.charge_code.toString(), c.id]) || []);
        }
      }

      // Get units of measurement
      const uoms = [...new Set(data.invoices.map(inv => inv.unit_of_measurement).filter(Boolean))];
      let uomMap = new Map<string, string>();
      
      if (uoms.length > 0) {
        const { data: units, error: uomError } = await client
          .from('units_of_measurement')
          .select('id, uom_code')
          .in('uom_code', uoms as string[]);

        if (uomError) {
          logger.error({ ...ctx, error: uomError }, 'Failed to fetch UOMs');
        } else {
          uomMap = new Map(units?.map(u => [u.uom_code, u.id]) || []);
        }
      }

      let uploadedCount = 0;
      const errors: string[] = [];

      // Process each invoice
      for (const [invoiceNumber, invoiceData] of Object.entries(groupedInvoices)) {
        try {
          const carrierId = carrierMap.get(invoiceData.header.carrier_name);
          
          if (!carrierId) {
            errors.push(`Invoice ${invoiceNumber}: Carrier "${invoiceData.header.carrier_name}" not found`);
            continue;
          }

          // Calculate total amount
          const totalAmount = invoiceData.lines.reduce((sum, line) => 
            sum + parseFloat(line.total_amount || '0'), 0
          );

          // Get currency ID
          const currencyId = currencyMap.get(invoiceData.header.currency_code || 'USD');
          
          if (!currencyId) {
            errors.push(`Invoice ${invoiceNumber}: Currency "${invoiceData.header.currency_code}" not found`);
            continue;
          }

          // Insert invoice header
          const { data: invoice, error: invoiceError } = await client
            .from('invoices')
            .insert({
              account_id: data.accountId,
              invoice_number: invoiceData.header.invoice_number,
              bol_number: invoiceData.header.bol_number,
              carrier_id: carrierId,
              invoice_date: invoiceData.header.invoice_date,
              currency_id: currencyId,
              total_amount: totalAmount,
              status: invoiceData.header.status,
              file_name: `${invoiceData.header.invoice_number}.csv`,
              file_type: 'csv',
              created_by: user.id,
            })
            .select()
            .single();

          if (invoiceError) {
            logger.error({ ...ctx, invoiceNumber, error: invoiceError }, 'Failed to create invoice');
            errors.push(`Invoice ${invoiceNumber}: ${invoiceError.message}`);
            continue;
          }

          // Insert line items
          const lineItems = invoiceData.lines.map(line => ({
            invoice_id: invoice.id,
            line_number: parseInt(line.line_number) || 1,
            charge_code_id: chargeCodeMap.get(line.charge_code) || null,
            description: line.description || line.charge_name,
            quantity: parseFloat(line.quantity) || 1,
            unit_rate: parseFloat(line.unit_rate) || 0,
            rate: parseFloat(line.unit_rate) || 0,
            total_amount: parseFloat(line.total_amount) || 0,
            unit_of_measurement_id: uomMap.get(line.unit_of_measurement) || null,
            uom: line.unit_of_measurement || null,
            origin_location: line.origin_location || null,
            port_of_loading: line.port_of_loading || null,
            port_of_discharge: line.port_of_discharge || null,
            destination_location: line.delivery_location || null,
            currency_id: currencyId,
          }));

          const { error: lineError } = await client
            .from('invoice_line_items')
            .insert(lineItems);

          if (lineError) {
            logger.error({ ...ctx, invoiceNumber, error: lineError }, 'Failed to create line items');
            errors.push(`Invoice ${invoiceNumber}: Failed to create line items`);
            
            // Rollback invoice
            await client.from('invoices').delete().eq('id', invoice.id);
            continue;
          }

          // Trigger validation
          const { error: validationError } = await (client as any)
            .from('validation_queue')
            .insert({
              account_id: data.accountId,
              invoice_id: invoice.id,
              priority: 3,
              created_by: user.id,
            });

          if (validationError) {
            logger.warn({ ...ctx, invoiceNumber, error: validationError }, 'Failed to queue validation');
          }

          uploadedCount++;
          logger.info({ ...ctx, invoiceNumber, invoiceId: invoice.id }, 'Invoice uploaded successfully');
          
        } catch (error) {
          logger.error({ ...ctx, invoiceNumber, error }, 'Unexpected error processing invoice');
          errors.push(`Invoice ${invoiceNumber}: Unexpected error`);
        }
      }

      const result = {
        uploadedCount,
        totalCount: Object.keys(groupedInvoices).length,
        errors: errors.length > 0 ? errors : undefined,
      };

      logger.info({ ...ctx, result }, 'CSV upload completed');

      return {
        success: true,
        data: result,
      };

    } catch (error) {
      logger.error({ ...ctx, error }, 'CSV upload failed');
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Upload failed',
      };
    }
  },
  {
    auth: true,
    schema: UploadInvoicesCsvSchema,
  }
);