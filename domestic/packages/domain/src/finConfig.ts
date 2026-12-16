/**
 * FIN lane · the finance configuration keys, registered on a ConfigService at runtime.
 *
 * configService.ts deliberately registers no key whose SEMANTICS an open client question
 * defines (its BOUNDARY note). The demo runs on labeled assumptions instead (docs/14), so the
 * finance services register those keys here with the ASM value as the registry default and
 * read the billing-critical ones with getRequired (an unseeded tenant fails loudly; migration
 * 011's seed_default_finance_config seeds them).
 */
import { ConfigService, InvalidConfigValueError, type ConfigKeyDefinition } from './configService';
import type { QueryRunner } from './spendAuthService';
import { numberFormatProblem } from './invoiceNumber';

type QueryRunnerLike = QueryRunner;

const str = (key: string, allowed?: ReadonlyArray<string>) => (raw: unknown): string => {
  if (typeof raw !== 'string' || raw.trim() === '') throw new InvalidConfigValueError(key, 'expected non-empty string');
  if (allowed && !allowed.includes(raw)) throw new InvalidConfigValueError(key, `expected one of ${allowed.join(' | ')}, got "${raw}"`);
  return raw;
};
const optStr = (key: string) => (raw: unknown): string | null => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') throw new InvalidConfigValueError(key, `expected string, got ${typeof raw}`);
  return raw;
};
/**
 * A document number FORMAT, strict on a WRITE: the longest number it can render must be a legal GST number
 * (at most 16 characters, letters, digits, "/" and "-", not starting with 0, "/" or "-"). The registry's
 * `parse` is what the Settings route runs before it stores anything. Reads use `lenientFormat` (parseStored),
 * so a tenant that stored an older, longer format still loads and still reads; the issue-time guard in
 * invoiceNumber.ts is what stops such a number actually being issued.
 */
const numberFormat = (key: string) => (raw: unknown): string => {
  const value = str(key)(raw);
  const problem = numberFormatProblem(value);
  if (problem) throw new InvalidConfigValueError(key, `"${value}" is not an acceptable number format: ${problem}. Use at most 16 characters in all, only letters, digits, "/" and "-", and do not start with 0, "/" or "-". For example BLI/{fy}/{seq6} renders BLI/26-27/000001.`);
  return value;
};
const lenientFormat = (key: string) => str(key);
const bool = (key: string) => (raw: unknown): boolean => {
  if (typeof raw !== 'boolean') throw new InvalidConfigValueError(key, `expected true or false, got ${typeof raw}`);
  return raw;
};
const days = (key: string) => (raw: unknown): number => {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 365) throw new InvalidConfigValueError(key, `expected a whole number of days 0..365, got ${String(raw)}`);
  return n;
};
const pct = (key: string) => (raw: unknown): number => {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100) throw new InvalidConfigValueError(key, `expected 0..100, got ${String(raw)}`);
  return n;
};

export const FIN_KEYS = {
  gstDefaultRatePct: 'gst.default_rate_pct',
  gstGsp: 'gst.gsp',
  invoiceNumberFormat: 'invoice.number_format',
  invoiceTrigger: 'invoice.trigger',
  invoiceConsolidation: 'invoice.consolidation',
  invoiceDrawdownBasis: 'invoice.drawdown_basis',
  creditNoteNumberFormat: 'credit_note.number_format',
  receivablesInTrizel: 'finance.receivables_in_trizel',
  arCreditDays: 'ar.credit_days',
  poConsumptionTrigger: 'po.consumption_trigger',
  poExhaustionBehaviour: 'po.exhaustion_behaviour',
  gpLateCostPolicy: 'gp.late_cost_policy',
  cw1MappingEnforced: 'cw1.mapping_enforced',
  supplierLegalName: 'supplier.legal_name',
  supplierGstin: 'supplier.gstin',
  supplierPan: 'supplier.pan',
  supplierCin: 'supplier.cin',
  supplierLut: 'supplier.lut_number',
  supplierAddress: 'supplier.address',
  supplierCity: 'supplier.city',
  supplierPin: 'supplier.pin',
  supplierState: 'supplier.state',
  supplierEmail: 'supplier.email',
  supplierBankDetails: 'supplier.bank_details',
} as const;

export const FIN_CONFIG_KEYS: ReadonlyArray<ConfigKeyDefinition<unknown>> = [
  { key: FIN_KEYS.gstDefaultRatePct, scope: 'tenant', defaultValue: 18, parse: pct(FIN_KEYS.gstDefaultRatePct),
    description: 'docs/01 §13.3 slab used when seeding charge_tax_attributes. Read by the seed function only; every invoice line takes its rate from its charge code row.' },
  { key: FIN_KEYS.gstGsp, scope: 'tenant', defaultValue: 'none', parse: str(FIN_KEYS.gstGsp),
    description: 'ASM-08 · GSP provider; "none" = IRN-ready payload only, no filing (Q-11).' },
  // TENANT-NEUTRAL, since migration 096. Was 'BLIS/INV/{fy}/{seq5}'. BLIS is Broekman's own series;
  // a shipped default carrying it put another company's prefix on a second tenant's tax invoices.
  { key: FIN_KEYS.invoiceNumberFormat, scope: 'tenant', defaultValue: 'INV/{fy}/{seq5}', parse: numberFormat(FIN_KEYS.invoiceNumberFormat), parseStored: lenientFormat(FIN_KEYS.invoiceNumberFormat),
    description: 'Invoice number pattern; tokens {FY} {fy} {yyyy} {yy} {seq} {seqN}. Sequence is per account + financial year. Tenant-neutral default: the house prefix is tenant data (migration 096).' },
  { key: FIN_KEYS.invoiceTrigger, scope: 'customer', defaultValue: 'pod_received', parse: str(FIN_KEYS.invoiceTrigger, ['delivered', 'pod_received']),
    description: 'ASM-06 · the LR state that makes it invoice-eligible (Q-09). Release stays manual.' },
  { key: FIN_KEYS.invoiceConsolidation, scope: 'customer', defaultValue: 'calendar_month', parse: str(FIN_KEYS.invoiceConsolidation, ['calendar_month']),
    description: 'ASM-06 · consolidation period for consolidated-invoice customers.' },
  { key: FIN_KEYS.invoiceDrawdownBasis, scope: 'tenant', defaultValue: 'grand_total', parse: str(FIN_KEYS.invoiceDrawdownBasis, ['grand_total', 'taxable_value']),
    description: 'What an issued invoice draws from the blanket PO: the grand total (incl. GST and disbursements) or the taxable value only.' },
  { key: FIN_KEYS.creditNoteNumberFormat, scope: 'tenant', defaultValue: 'CRN/{fy}/{seq5}', parse: numberFormat(FIN_KEYS.creditNoteNumberFormat), parseStored: lenientFormat(FIN_KEYS.creditNoteNumberFormat),
    description: 'FIN-1B · credit note number pattern; same tokens as invoice.number_format. Its OWN sequence, per account + financial year: sharing the invoice counter would put gaps in the invoice series, which the GST consecutive-serial rule forbids.' },
  { key: FIN_KEYS.receivablesInTrizel, scope: 'tenant', defaultValue: true, parse: bool(FIN_KEYS.receivablesInTrizel),
    description: 'OQ-061 · when off, receivables, receipts and ageing are kept in the company\'s own accounting system and the desks hide them (the AR register, receipts, ageing and balance columns, the Outstanding report and the customer balance). Read by the screens only: the receipt and AR API behaviour is unchanged. Default on: Trizel keeps receivables unless a tenant says otherwise. Decision reference OQ-061 for the first tenant to use it.' },
  { key: FIN_KEYS.arCreditDays, scope: 'customer', defaultValue: 30, parse: days(FIN_KEYS.arCreditDays),
    description: 'FIN-10 · payment term in days. Resolved once when the invoice is issued and stored on the provision entry as due_date; ageing itself follows the client brief and is measured from invoice_date.' },
  { key: FIN_KEYS.poConsumptionTrigger, scope: 'tenant', defaultValue: 'invoice_issued', parse: str(FIN_KEYS.poConsumptionTrigger, ['invoice_issued', 'invoice_accepted', 'invoice_paid']),
    description: 'ASM-05 · what consumes a spend authorisation (Q-08). Only invoice_issued is implemented; other values are refused, not guessed.' },
  { key: FIN_KEYS.poExhaustionBehaviour, scope: 'tenant', defaultValue: 'continue_hold_billing', parse: str(FIN_KEYS.poExhaustionBehaviour, ['continue_hold_billing', 'hard_stop']),
    description: 'ASM-07 · an exhausted PO holds billing (invoices refused) while operations continue; hard_stop is the config flip (Q-10).' },
  { key: FIN_KEYS.gpLateCostPolicy, scope: 'tenant', defaultValue: 'restate', parse: str(FIN_KEYS.gpLateCostPolicy, ['restate', 'provision']),
    description: 'ASM-04 · a cost line after invoicing restates GP on the LR (GP_RESTATED); provision is the Q-07 alternative, not built.' },
  { key: FIN_KEYS.cw1MappingEnforced, scope: 'tenant', defaultValue: false,
    parse: (raw: unknown): boolean => {
      if (typeof raw !== 'boolean') throw new InvalidConfigValueError(FIN_KEYS.cw1MappingEnforced, `expected true or false, got ${JSON.stringify(raw)}`);
      return raw;
    },
    description: 'TRZ-213 · when true, an invoice or credit note carrying a charge code with no complete CargoWise One mapping (charge code, ledger and the tax code for its tax case) cannot be finalised. Off until the mapping Broekman Finance signs is loaded; read by the dom183 trigger as well as the services.' },
  { key: FIN_KEYS.supplierLegalName, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierLegalName), description: 'Invoice supplier block: legal name.' },
  { key: FIN_KEYS.supplierGstin, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierGstin), description: 'Invoice supplier block: GSTIN (mandatory on a tax invoice).' },
  { key: FIN_KEYS.supplierPan, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierPan), description: 'Invoice supplier block: PAN.' },
  { key: FIN_KEYS.supplierCin, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierCin), description: 'Invoice supplier block: CIN (docs/01 §14).' },
  { key: FIN_KEYS.supplierLut, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierLut), description: 'Invoice supplier block: LUT number (docs/01 §14; export supplies only).' },
  { key: FIN_KEYS.supplierAddress, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierAddress), description: 'Invoice supplier block: address line.' },
  { key: FIN_KEYS.supplierCity, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierCity), description: 'Invoice supplier block: city.' },
  { key: FIN_KEYS.supplierPin, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierPin), description: 'Invoice supplier block: PIN code.' },
  { key: FIN_KEYS.supplierState, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierState), description: 'Invoice supplier block: state name (resolved to the GST state code on the print model).' },
  { key: FIN_KEYS.supplierEmail, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierEmail), description: 'Invoice supplier block: accounts email.' },
  { key: FIN_KEYS.supplierBankDetails, scope: 'tenant', defaultValue: null, parse: optStr(FIN_KEYS.supplierBankDetails), description: 'Invoice footer: bank details line.' },
];

/** A ConfigService over the caller's own session (RLS scopes tenant_config), with the finance keys registered. */
export function financeConfig(run: QueryRunnerLike): ConfigService {
  const cfg = new ConfigService(async (accountId) =>
    (await run('select key, value from public.tenant_config where account_id = $1', [accountId])).rows);
  for (const d of FIN_CONFIG_KEYS) cfg.registerKey(d);
  return cfg;
}
