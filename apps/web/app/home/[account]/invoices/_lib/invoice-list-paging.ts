import { z } from 'zod';

/**
 * TRZ-522 · paging of the shipper "All Invoices" list.
 *
 * The list used to be the dashboard's "recent 10" preview, so a shipper with more than ten invoices never saw the
 * rest. It is now read one page at a time in the database, with a `count: 'exact'` total
 * (docs/application/06-row-cap.md, rule 1).
 *
 * Shared by the client (the dashboard) and the server (the query and the action's input), so it holds no server code.
 */

export const INVOICE_LIST_PAGE_SIZE = 25;

/** The largest page a caller may ask for. */
export const INVOICE_LIST_MAX_PAGE_SIZE = 50;

/** Parses the page the browser asks for. A value that does not parse falls back to its default. */
export const InvoiceListPagingSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(INVOICE_LIST_MAX_PAGE_SIZE)
    .catch(INVOICE_LIST_PAGE_SIZE),
});

export type InvoiceListPaging = z.infer<typeof InvoiceListPagingSchema>;

export const DEFAULT_INVOICE_LIST_PAGING: InvoiceListPaging =
  InvoiceListPagingSchema.parse({});
