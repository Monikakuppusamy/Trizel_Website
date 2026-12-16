/**
 * TRZ-213 · 1A-FIN-026 · OQ-060 · the CargoWise One (CW1) mapping, and the check that a document is mapped.
 *
 * The mapping says how each Trizel charge code posts in CW1: the CW1 charge code, ledger and tax code for each tax
 * case (cw1_charge_mappings, dom183), plus the ledgers that are not per charge code (cw1_ledger_mappings). Every CW1
 * value is Broekman Finance's to give: the rows are loaded from the sheet they sign
 * (domestic/docs/cw1-mapping-template.md), never guessed.
 *
 * THE CHECK. Once a tenant sets `cw1.mapping_enforced` (finConfig.ts), an invoice or credit note carrying a charge
 * code with no complete mapping for its tax case cannot be finalised. invoiceService.issue and
 * creditNoteService.issue call assertChargeCodesMapped before a number is drawn, so the desk gets a typed error
 * naming the codes; the dom183 trigger is the floor under every other path (SQLSTATE FN019). Until the key is set,
 * nothing changes: the guard ships switched off because no tenant has a mapping yet.
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';

/** Who may write the mapping: the permission that already gates the charge-code catalogue the mapping keys on. */
export const CW1_MAPPING_WRITE_PERMISSION = 'reference_data.manage' as const;
export const CW1_MAPPING_ENFORCED_KEY = 'cw1.mapping_enforced';

export type Cw1Document = 'invoice' | 'credit note';

export class UnmappedChargeCodesError extends Error {
  constructor(
    public readonly document: Cw1Document,
    public readonly codes: readonly string[],
    public readonly gstType: 'cgst_sgst' | 'igst',
  ) {
    const plural = codes.length !== 1;
    super(
      `This ${document} cannot be finalised: charge code${plural ? 's' : ''} ${codes.join(', ')} ${plural ? 'have' : 'has'} no ` +
      `CargoWise One mapping for ${gstType === 'igst' ? 'IGST (other state)' : 'CGST and SGST (same state)'} tax. ` +
      `Add the CW1 charge code, ledger and tax code for ${plural ? 'each' : 'it'} in the CW1 mapping, then finalise again.`,
    );
    this.name = 'UnmappedChargeCodesError';
  }
}

export class Cw1MappingPermissionDeniedError extends Error {
  constructor() {
    super(`You need the ${CW1_MAPPING_WRITE_PERMISSION} permission on this account to change the CargoWise One mapping.`);
    this.name = 'Cw1MappingPermissionDeniedError';
  }
}

const SOURCES: Record<Cw1Document, { table: string }> = {
  invoice: { table: 'customer_invoices' },
  'credit note': { table: 'credit_notes' },
};

/**
 * Throws UnmappedChargeCodesError when the tenant enforces the mapping and the document carries a code with no complete
 * mapping for its tax case. Does nothing when the tenant has not switched the check on.
 */
export async function assertChargeCodesMapped(run: QueryRunner, accountId: string, document: Cw1Document, documentId: string): Promise<void> {
  const s = SOURCES[document];
  // The same helper the dom183 trigger reads through, so the service and the floor under it give the same answer.
  const r = (await run(
    `select d.gst_type::text as gst_type,
            public.trz_cw1_unmapped_on_document($1, $3, d.id, d.gst_type) as unmapped
       from public.${s.table} d
      where d.id = $2 and d.account_id = $1`,
    [accountId, documentId, document])).rows[0];
  if (!r) return;
  const unmapped = (r.unmapped ?? []) as string[];
  if (unmapped.length > 0) throw new UnmappedChargeCodesError(document, unmapped, r.gst_type);
}

const cw1Value = z.string().trim().min(1).max(64).nullable().optional();

export const ChargeMappingSchema = z.object({
  accountId: z.string().uuid(),
  side: z.enum(['sell', 'buy']),
  // Upper case, as charge_tax_attributes (dom011) and the dom183 table check require: 'Freight' never matches 'FREIGHT'.
  trizelCode: z.string().trim().min(1).refine((code) => code === code.toUpperCase(), {
    message: 'A Trizel charge code is upper case, for example FREIGHT.',
  }),
  cw1ChargeCode: cw1Value,
  cw1Ledger: cw1Value,
  cw1TaxCodeCgstSgst: cw1Value,
  cw1TaxCodeIgst: cw1Value,
  agreedBy: z.string().trim().min(1).nullable().optional(),
  agreedOn: z.string().date().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export const LEDGER_ITEMS = [
  'output_cgst', 'output_sgst', 'output_igst', 'receivable', 'round_off', 'credit_note',
  'input_cgst', 'input_sgst', 'input_igst', 'reverse_charge', 'tds', 'payable',
] as const;

export const LedgerMappingSchema = z.object({
  accountId: z.string().uuid(),
  item: z.enum(LEDGER_ITEMS),
  cw1Ledger: cw1Value,
  agreedBy: z.string().trim().min(1).nullable().optional(),
  agreedOn: z.string().date().nullable().optional(),
  notes: z.string().nullable().optional(),
});

/** Loads and reads the mapping, as the signed-in seat (RLS and the dom183 write gates in force). */
export function createCw1MappingService(run: QueryRunner) {
  async function assertCanWrite(accountId: string): Promise<void> {
    const r = await run(
      `select public.has_permission((select auth.uid()), $1::uuid, $2::public.app_permissions) as ok`,
      [accountId, CW1_MAPPING_WRITE_PERMISSION],
    );
    if (!r.rows[0]?.ok) throw new Cw1MappingPermissionDeniedError();
  }

  return {
    async upsertChargeMapping(input: z.input<typeof ChargeMappingSchema>) {
      const p = ChargeMappingSchema.parse(input);
      await assertCanWrite(p.accountId);
      const r = await run(
        `insert into public.cw1_charge_mappings
           (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst, agreed_by, agreed_on, notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10)
         on conflict (account_id, side, trizel_code) do update set
           cw1_charge_code = excluded.cw1_charge_code, cw1_ledger = excluded.cw1_ledger,
           cw1_tax_code_cgst_sgst = excluded.cw1_tax_code_cgst_sgst, cw1_tax_code_igst = excluded.cw1_tax_code_igst,
           agreed_by = excluded.agreed_by, agreed_on = excluded.agreed_on, notes = excluded.notes,
           updated_by = (select auth.uid()), updated_at = now()
         returning *`,
        [p.accountId, p.side, p.trizelCode, p.cw1ChargeCode ?? null, p.cw1Ledger ?? null, p.cw1TaxCodeCgstSgst ?? null,
         p.cw1TaxCodeIgst ?? null, p.agreedBy ?? null, p.agreedOn ?? null, p.notes ?? null],
      );
      return r.rows[0];
    },

    async upsertLedgerMapping(input: z.input<typeof LedgerMappingSchema>) {
      const p = LedgerMappingSchema.parse(input);
      await assertCanWrite(p.accountId);
      const r = await run(
        `insert into public.cw1_ledger_mappings (account_id, item, cw1_ledger, agreed_by, agreed_on, notes)
         values ($1,$2,$3,$4,$5::date,$6)
         on conflict (account_id, item) do update set
           cw1_ledger = excluded.cw1_ledger, agreed_by = excluded.agreed_by, agreed_on = excluded.agreed_on,
           notes = excluded.notes, updated_by = (select auth.uid()), updated_at = now()
         returning *`,
        [p.accountId, p.item, p.cw1Ledger ?? null, p.agreedBy ?? null, p.agreedOn ?? null, p.notes ?? null],
      );
      return r.rows[0];
    },

    /** The active sell-side charge codes of the account with no complete mapping, for each tax case. What is left to agree. */
    async unmappedActiveCodes(accountId: string) {
      const r = await run(
        `select public.cw1_unmapped_charge_codes($1, 'cgst_sgst', array(select charge_code from public.charge_tax_attributes where account_id = $1 and is_active)) as cgst_sgst,
                public.cw1_unmapped_charge_codes($1, 'igst',      array(select charge_code from public.charge_tax_attributes where account_id = $1 and is_active)) as igst`,
        [accountId]);
      return { cgstSgst: (r.rows[0]?.cgst_sgst ?? []) as string[], igst: (r.rows[0]?.igst ?? []) as string[] };
    },

    async list(accountId: string) {
      const charges = (await run(`select * from public.cw1_charge_mappings where account_id = $1 order by side, trizel_code`, [accountId])).rows;
      const ledgers = (await run(`select * from public.cw1_ledger_mappings where account_id = $1 order by item`, [accountId])).rows;
      return { charges, ledgers };
    },
  };
}
