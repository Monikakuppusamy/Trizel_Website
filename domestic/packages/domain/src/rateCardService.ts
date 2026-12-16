/**
 * AT-COM-008 / AT-COM-010 / AT-COM-012 / AT-COM-013 · rate cards, vendor rates, and the
 * auto-application that makes the proposal's sentence true:
 *
 *   "agreed rates with each customer, stored per mode and lane in the Rate Card module. When a
 *    shipment is created, charges auto-populate from the rate card. No manual calculation."
 *
 * Same contract as spendAuthService and chargeLineService: an injected query runner, the
 * CALLER's authenticated session, RLS in force, never service-role. Money is INTEGER PAISE.
 *
 * WHAT IS DECIDED WHERE
 *   rateResolver.ts (pure)  which rate line wins, and what it prices to
 *   this file               what the LR's facts are, which permissions apply, what gets written
 *
 * PERMISSIONS · deliberately three tiers, because they are three different acts:
 *   SET a rate      rate_cards.create | rate_cards.edit | rate_cards.manage   (lsp_owner, lsp_account_manager, lsp_operations_manager)
 *   APPLY a rate    shipments.manage | invoices.create | invoices.admin       (RATE_APPLY_PERMISSIONS)
 *   PREVIEW a rate  shipments.view | shipments.manage | invoices.create | invoices.admin   (writes nothing)
 *   OVERRIDE a line rate_cards.edit | rate_cards.manage | invoices.admin | invoices.process   (OVERRIDE_PERMISSIONS)
 * Until CR-36 (18 Oct, TRZ-195) applying was the widest tier, on the reading that it cannot invent a
 * number. The database cannot tell an applied line from a typed one, so applying now needs the same
 * permissions as writing a line by hand. Previewing writes nothing and keeps the wider set.
 *
 * Q-06 BOUNDARY · the chargeable weight is resolved on the SERVER from the LR's own facts and
 * the tenant's configured volumetric divisor (migration 004); the client never computes it and
 * no divisor is written in this file. Which weight is authoritative for billing is still Broekman's
 * to answer; `weightBasis` on every result names the one that was used, so the answer is a
 * configuration change and not an archaeology exercise.
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';
import { ConfigService } from './configService';
import {
  calculateGrossProfit, assertCostVisible, costIsVisible, sellIsVisible, COST_VISIBILITY_PERMISSIONS,
} from './grossProfit';
import {
  selectRateLines, priceAll, type RateCandidate, type PricedRate, type WeightBracket,
} from './rateResolver';

/* ------------------------------------------------------------------ permissions */

export const RATE_CARD_WRITE_PERMISSIONS = ['rate_cards.create', 'rate_cards.edit', 'rate_cards.manage'] as const;
export const RATE_CARD_READ_PERMISSIONS = ['rate_cards.view', 'rate_cards.create', 'rate_cards.edit', 'rate_cards.manage'] as const;
export const VENDOR_WRITE_PERMISSIONS = ['vendors.manage', 'partners.manage'] as const;
export const VENDOR_READ_PERMISSIONS = ['vendors.view', 'vendors.manage', 'partners.manage'] as const;
/**
 * Who may APPLY an approved rate card or vendor rates to an LR (previewing is RATE_PREVIEW_PERMISSIONS).
 *
 * NARROWED 18-Oct (CR-36, TRZ-195). This list began with 'shipments.view', on the reading that applying
 * an approved rate "cannot invent a number" (DEC-22). DEC-22 governs how a rate is CHOSEN, not who may
 * write a line, and the database cannot tell an applied line from a typed one: dom123 had to admit
 * shipments.view on INSERT and DELETE of lr_charge_lines and lr_cost_lines, so the field seats, lsp_viewer
 * and lsp_management could type or remove a money line directly. None of them prices an LR. The tier is
 * now the manual-pricing tier (LINE_PERMISSIONS); dom127 narrows the four policies to match. Previewing,
 * which writes nothing, keeps the wider tier.
 */
export const RATE_APPLY_PERMISSIONS = ['shipments.manage', 'invoices.create', 'invoices.admin'] as const;
/**
 * Who may PREVIEW what a rate card would produce for an LR. resolvePreview writes nothing, so it keeps the
 * wider tier that applying had before CR-36: the management seat approves rate cards and needs to see what
 * one would charge, and a seat that can see a shipment may see what it would cost. Seeing is not pricing.
 */
export const RATE_PREVIEW_PERMISSIONS = ['shipments.view', 'shipments.manage', 'invoices.create', 'invoices.admin'] as const;
/**
 * Who may reprice a line that has already been priced.
 *
 * NARROWED 24-Aug, before this was ever routed. The list read
 * ['shipments.manage', 'invoices.create', 'invoices.admin'], and measured against
 * role_permissions that admitted THREE OUTSIDE PARTIES: `customer` holds invoices.create, and
 * shipper_account_manager and shipper_operations_coordinator hold shipments.manage. A customer
 * could have rewritten what the customer is billed. It was not exploitable only because
 * overrideChargeLine had no HTTP caller - the same orphaned-service shape TRZ-OPS10 found in
 * dom017's cancel branch, and the reason to check the gate BEFORE adding the route rather than
 * after.
 *
 * The replacement is every internal seat that could override before, and no outside party:
 *   before, internal:  invoice_admin, lsp_account_manager, lsp_accounts, lsp_billing_specialist,
 *                      lsp_operations_manager, lsp_owner, owner
 *   after:             the same seven, plus invoice_processor
 *   dropped:           customer, shipper_account_manager, shipper_operations_coordinator
 * No internal seat lost the ability. `invoice_processor` gained it, being an internal invoicing
 * role that already holds invoices.process; narrowing that further is a founder decision, not a
 * silent one.
 *
 * The four names are held ONLY by internal roles today - that is the property that matters, and it
 * is asserted rather than assumed (rateCardService.integration.test.ts OV-EXT, which fails if any
 * outside party is ever granted one of them).
 */
export const OVERRIDE_PERMISSIONS = [
  'rate_cards.edit', 'rate_cards.manage', 'invoices.admin', 'invoices.process',
] as const;

/* ------------------------------------------------------------------ errors */

export class PermissionDeniedError extends Error {
  constructor(public readonly permissions: ReadonlyArray<string>) {
    super(`You need one of ${permissions.join(', ')} on this account to do that.`);
    this.name = 'PermissionDeniedError';
  }
}
export class LrNotFoundError extends Error {
  constructor() { super('LR not found or not visible to your account.'); this.name = 'LrNotFoundError'; }
}
export class RateCardNotFoundError extends Error {
  constructor(public readonly id: string) { super(`Rate card ${id} not found or not visible to your account.`); this.name = 'RateCardNotFoundError'; }
}
export class ChargeLineNotFoundError extends Error {
  constructor(public readonly id: string) { super(`Charge line ${id} not found or not visible to your account.`); this.name = 'ChargeLineNotFoundError'; }
}
export class CustomerNotFoundError extends Error {
  constructor(public readonly id: string) { super(`Customer ${id} is not in your customer list.`); this.name = 'CustomerNotFoundError'; }
}
export class VendorNotFoundError extends Error {
  constructor(public readonly id: string) { super(`Vendor ${id} is not in your partner network.`); this.name = 'VendorNotFoundError'; }
}
export class NoBillingCustomerError extends Error {
  constructor(public readonly lrNumber: string) {
    super(`LR ${lrNumber} has no billing customer, so there is no rate card to price it from.`);
    this.name = 'NoBillingCustomerError';
  }
}
export class LrAlreadyInvoicedError extends Error {
  constructor(public readonly lrNumber: string, public readonly status: string) {
    super(`LR ${lrNumber} is ${status}; its charge lines are frozen and cannot be re-rated.`);
    this.name = 'LrAlreadyInvoicedError';
  }
}
export class AlreadyRatedError extends Error {
  constructor(public readonly lrNumber: string, public readonly count: number) {
    super(`LR ${lrNumber} already carries ${count} auto-rated charge line(s). Re-rate it with replace=true, which discards the auto-rated lines and keeps every manual and overridden one.`);
    this.name = 'AlreadyRatedError';
  }
}
export class UnknownChargeCodeError extends Error {
  constructor(public readonly chargeCode: string) {
    super(`The rate card prices ${chargeCode}, which is not a configured charge code (charge_tax_attributes) for this account.`);
    this.name = 'UnknownChargeCodeError';
  }
}
export class MissingOverrideReasonError extends Error {
  constructor() {
    super('Changing a priced line is an override and needs a reason (docs/01 §9 step 6: "the override must be logged").');
    this.name = 'MissingOverrideReasonError';
  }
}
export class NoWeightError extends Error {
  constructor(public readonly lrNumber: string) {
    super(`LR ${lrNumber} carries no weight at all (no chargeable, airline, airport, actual or declared weight), so a per-kg or slab rate cannot be applied.`);
    this.name = 'NoWeightError';
  }
}

/* ------------------------------------------------------------------ schemas */

/** The single source of truth for the rate basis / cost code enums (AT-COM-018 imports these rather than re-listing them, per this repo's own postmortem on drifted literal lists). */
export const RATE_BASES = ['per_kg', 'per_shipment', 'per_house_bill', 'slab', 'percentage'] as const;
const MODES = ['air_a2a', 'air_d2d'] as const;                     // Phase 1A is domestic air
export const COST_CODES = ['AIR_FREIGHT', 'PICKUP_TRANSPORT', 'DELIVERY_TRANSPORT', 'INTERBRANCH', 'HANDLING', 'OTHER'] as const;
// EXACTLY the six OQ-043 categories, in OQ-043's order (TRZ-072): the four docs/01 §10 names
// (AT-COM-004, migration 078) and the two dom187 adds, destination_agent (destination agent or
// partner) and terminal_handling (airport terminal or CFS handling). `other` was removed with
// migration 015's five-value CHECK: leaving it here would turn a value the database now refuses
// into a 500 at the storage layer instead of a 400 at the boundary, which is the wrong end.
// tests/vendorCategories.test.ts fails unless this list equals the enum the migrations build.
export const VENDOR_CATEGORIES = [
  'airline',
  'pickup_transport',
  'delivery_transport',
  'interbranch',
  'destination_agent',
  'terminal_handling',
] as const;
export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const CreateRateCardSchema = z.object({
  accountId: z.string().uuid(),
  customerId: z.string().uuid(),
  cardCode: z.string().trim().min(2).max(48),
  cardName: z.string().trim().min(1),
  mode: z.enum(MODES),
  effectiveFrom: z.string().regex(ISO_DATE).optional(),
  effectiveTo: z.string().regex(ISO_DATE).nullish(),
  notes: z.string().trim().min(1).optional(),
});
export type CreateRateCard = z.input<typeof CreateRateCardSchema>;

export const AddRateLineSchema = z.object({
  accountId: z.string().uuid(),
  rateCardId: z.string().uuid(),
  chargeCode: z.string().trim().toUpperCase().min(2).max(32),
  originLocationId: z.string().uuid().nullish(),
  destinationLocationId: z.string().uuid().nullish(),
  rateBasis: z.enum(RATE_BASES),
  ratePaise: z.number().int().min(0).nullish(),
  percentBp: z.number().int().min(0).max(100_000).nullish(),
  percentOfChargeCode: z.string().trim().toUpperCase().min(2).max(32).nullish(),
  minimumChargePaise: z.number().int().min(0).nullish(),
  effectiveFrom: z.string().regex(ISO_DATE).nullish(),
  effectiveTo: z.string().regex(ISO_DATE).nullish(),
  notes: z.string().trim().min(1).optional(),
  brackets: z.array(z.object({
    name: z.string().trim().min(1).optional(),
    weightFromKg: z.number().min(0),
    weightToKg: z.number().positive().nullish(),
    ratePaise: z.number().int().min(0),
    minimumChargePaise: z.number().int().min(0).nullish(),
  })).optional(),
});
export type AddRateLine = z.input<typeof AddRateLineSchema>;

/** The six, as a schema, so the list filter and the create path cannot disagree about the set. */
export const VendorCategorySchema = z.enum(VENDOR_CATEGORIES);
export const VENDOR_CATEGORY_VALUES: readonly string[] = VENDOR_CATEGORIES;

export const CreateVendorSchema = z.object({
  accountId: z.string().uuid(),
  vendorCode: z.string().trim().toUpperCase().min(2).max(32),
  vendorName: z.string().trim().min(1),
  category: z.enum(VENDOR_CATEGORIES),
  carrierId: z.string().uuid().nullish(),
  contactEmail: z.string().trim().min(3).nullish(),
  gstin: z.string().trim().min(15).max(15).nullish(),
});
export type CreateVendor = z.input<typeof CreateVendorSchema>;

export const AddVendorRateSchema = z.object({
  accountId: z.string().uuid(),
  vendorId: z.string().uuid(),
  costCode: z.enum(COST_CODES),
  mode: z.enum(MODES).nullish(),
  originLocationId: z.string().uuid().nullish(),
  destinationLocationId: z.string().uuid().nullish(),
  rateBasis: z.enum(RATE_BASES),
  ratePaise: z.number().int().min(0).nullish(),
  percentBp: z.number().int().min(0).max(100_000).nullish(),
  percentOfCostCode: z.enum(COST_CODES).nullish(),
  minimumChargePaise: z.number().int().min(0).nullish(),
  effectiveFrom: z.string().regex(ISO_DATE).optional(),
  effectiveTo: z.string().regex(ISO_DATE).nullish(),
  contractReference: z.string().trim().min(1).optional(),
  brackets: z.array(z.object({
    name: z.string().trim().min(1).optional(),
    weightFromKg: z.number().min(0),
    weightToKg: z.number().positive().nullish(),
    ratePaise: z.number().int().min(0),
    minimumChargePaise: z.number().int().min(0).nullish(),
  })).optional(),
});
export type AddVendorRate = z.input<typeof AddVendorRateSchema>;

/* ------------------------------------------------------------------ types */

export type WeightBasis = 'chargeable_weight' | 'airline_confirmed' | 'airport' | 'gross_actual' | 'declared';

export interface ResolvedWeight {
  readonly weightKg: number;
  readonly basis: WeightBasis;
  /** The tenant's configured volumetric divisor for the LR's mode; null when nothing was volumetric. */
  readonly divisor: number | null;
  readonly volumetricKg: number | null;
}

export type RatingSkipReason = 'no_rate_card' | 'no_line_matches_lane' | 'no_billing_customer';

export interface RatingOutcome {
  readonly lrId: string;
  readonly lrNumber: string;
  readonly applied: number;
  readonly replaced: number;
  /** Charge codes the card prices but a human already spoke for; left alone rather than duplicated. */
  readonly preserved: string[];
  readonly skipped: RatingSkipReason | null;
  readonly weight: ResolvedWeight | null;
  readonly rateCardId: string | null;
  readonly rateCardCode: string | null;
  readonly lines: any[];
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const INVOICED_STATES = new Set(['invoiced', 'closed']);

/** pg returns bigint/numeric as strings; normalise the money and quantity columns of a row. */
export function moneyRow<T extends Record<string, any>>(row: T): T {
  const out: Record<string, any> = { ...row };
  for (const k of Object.keys(out)) {
    if (k.endsWith('_paise') || k === 'quantity' || k.endsWith('_kg') || k === 'percent_bp') {
      out[k] = out[k] === null || out[k] === undefined ? null : Number(out[k]);
    }
  }
  return out as T;
}

/* ------------------------------------------------------------------ service */

export function createRateCardService(run: QueryRunner) {
  async function assertAny(accountId: string, permissions: ReadonlyArray<string>): Promise<void> {
    const r = await run(
      `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
         from unnest($2::text[]) as p`,
      [accountId, [...permissions]],
    );
    if (!r.rows[0]?.ok) throw new PermissionDeniedError(permissions);
  }

  const configFor = () => new ConfigService(async (accountId) =>
    (await run('select key, value from public.tenant_config where account_id = $1', [accountId])).rows);

  async function loadLr(accountId: string, lrId: string) {
    const r = await run(
      // lr_date comes back as to_char TEXT on purpose: a bare DATE arrives as a local-midnight
      // Date object through node-pg unless a type parser is installed, and FIN already printed
      // every invoice a day early that way (docs/08, 22 Aug). A rate window is decided on this
      // value, so it is a string from the first line.
      `select id, lr_number, status::text as status, mode::text as mode, billing_customer_id,
              origin_location_id, destination_location_id, to_char(lr_date, 'YYYY-MM-DD') as lr_date,
              chargeable_weight, airline_confirmed_weight, airport_weight, gross_weight_actual, gross_weight_declared
         from public.house_records where id = $1 and account_id = $2`,
      [lrId, accountId]);
    if (!r.rows[0]) throw new LrNotFoundError();
    return r.rows[0];
  }

  /**
   * The chargeable weight the SERVER resolves for this LR, and the basis it came from.
   *
   * When `house_records.chargeable_weight` is already set (the airport or airline step wrote it,
   * server-side, under ASM-03) that number IS the answer and nothing is recomputed. Otherwise -
   * a draft LR, before anything has been weighed - the best available weight is used, volumetric
   * is computed from the packages with the TENANT'S configured divisor, and chargeable is the
   * greater of the two (docs/01 §5). Nothing is written back: the LR's own chargeable weight is
   * the field path's to set, and re-rating after the airline confirms is an explicit act.
   */
  async function resolveWeight(accountId: string, lr: any): Promise<ResolvedWeight> {
    if (lr.chargeable_weight !== null && lr.chargeable_weight !== undefined) {
      return { weightKg: Number(lr.chargeable_weight), basis: 'chargeable_weight', divisor: null, volumetricKg: null };
    }
    const pairs: ReadonlyArray<readonly [WeightBasis, unknown]> = [
      ['airline_confirmed', lr.airline_confirmed_weight],
      ['airport', lr.airport_weight],
      ['gross_actual', lr.gross_weight_actual],
      ['declared', lr.gross_weight_declared],
    ];
    const hit = pairs.find(([, v]) => v !== null && v !== undefined);
    if (!hit) throw new NoWeightError(lr.lr_number);
    const authoritative = Number(hit[1]);

    const cfg = configFor(), scope = { accountId };
    const mode = String(lr.mode).toUpperCase();
    const divisor = await cfg.getRequired<number>(`volumetric_divisor.${mode}`, scope);
    const multiplier = mode === 'RAIL' ? await cfg.getRequired<number>('volumetric_multiplier.RAIL', scope) : 1;
    const pk = (await run(`select pieces, length_cm, breadth_cm, height_cm from public.lr_packages where house_record_id = $1`, [lr.id])).rows;
    const volumetric = Math.round(
      pk.reduce((s: number, p: any) => s + ((num(p.pieces) * num(p.length_cm) * num(p.breadth_cm) * num(p.height_cm)) / divisor) * multiplier, 0) * 100) / 100;
    return { weightKg: Math.max(authoritative, volumetric), basis: hit[0], divisor, volumetricKg: volumetric };
  }

  /** The account's active charge codes with their tax attributes, keyed by code (same source as FIN). */
  async function taxAttributes(accountId: string): Promise<Map<string, any>> {
    const r = await run(
      `select charge_code, display_name, sac_code, gst_rate_pct, is_disbursement, sort_order
         from public.charge_tax_attributes where account_id = $1 and is_active order by sort_order, charge_code`,
      [accountId]);
    return new Map(r.rows.map((a: any) => [a.charge_code, a]));
  }

  function bracketsOf(rows: any[], parentKey: string, parentId: string): WeightBracket[] {
    return rows.filter((b) => b[parentKey] === parentId).map((b) => ({
      id: b.id, name: b.bracket_name,
      weightFromKg: Number(b.weight_from_kg),
      weightToKg: b.weight_to_kg === null ? null : Number(b.weight_to_kg),
      ratePaise: Number(b.rate_paise),
      minimumChargePaise: b.minimum_charge_paise === null ? null : Number(b.minimum_charge_paise),
    }));
  }

  /** The later of two ISO dates; used to intersect a line's window with its card's. */
  const laterOf = (a: string, b: string | null) => (b === null ? a : (a > b ? a : b));
  const earlierOf = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : (a < b ? a : b));

  /**
   * Every sell-side rate line that could apply to this customer, mode and date, normalised into
   * the resolver's shape. The card's validity window is INTERSECTED with the line's, so
   * "narrower validity beats wider" is judged on the window that actually applies.
   */
  async function loadSellCandidates(accountId: string, customerId: string, mode: string, onDate: string): Promise<RateCandidate[]> {
    const r = await run(
      `select l.id, l.charge_code, l.origin_location_id, l.destination_location_id, l.rate_basis::text as rate_basis,
              l.rate_paise, l.percent_bp, l.percent_of_charge_code, l.minimum_charge_paise,
              to_char(coalesce(l.effective_from, c.effective_from), 'YYYY-MM-DD') as line_from,
              to_char(l.effective_to, 'YYYY-MM-DD') as line_to,
              to_char(c.effective_from, 'YYYY-MM-DD') as card_from,
              to_char(c.effective_to, 'YYYY-MM-DD') as card_to,
              c.id as card_id, c.card_code
         from public.customer_rate_lines l
         join public.customer_rate_cards c on c.id = l.rate_card_id
        where l.account_id = $1 and c.account_id = $1
          and c.customer_id = $2 and c.mode = $3::public.transport_mode
          and c.is_active and l.is_active
          and c.effective_from <= $4::date and (c.effective_to is null or c.effective_to >= $4::date)`,
      [accountId, customerId, mode, onDate]);
    if (r.rows.length === 0) return [];
    const brackets = (await run(
      `select b.* from public.domestic_rate_weight_brackets b
        where b.account_id = $1 and b.is_active and b.customer_rate_line_id = any($2::uuid[])`,
      [accountId, r.rows.map((x: any) => x.id)])).rows;
    return r.rows.map((x: any) => ({
      id: x.id,
      label: `${x.card_code}/${x.charge_code}`,
      key: x.charge_code,
      originLocationId: x.origin_location_id,
      destinationLocationId: x.destination_location_id,
      basis: x.rate_basis,
      ratePaise: x.rate_paise === null ? null : Number(x.rate_paise),
      percentBp: x.percent_bp === null ? null : Number(x.percent_bp),
      percentOfKey: x.percent_of_charge_code,
      minimumChargePaise: x.minimum_charge_paise === null ? null : Number(x.minimum_charge_paise),
      effectiveFrom: laterOf(x.line_from, x.card_from),
      effectiveTo: earlierOf(x.line_to, x.card_to),
      brackets: bracketsOf(brackets, 'customer_rate_line_id', x.id),
      cardId: x.card_id, cardCode: x.card_code,
    })) as (RateCandidate & { cardId: string; cardCode: string })[];
  }

  /** Every buy-side rate of ONE vendor for one cost code, normalised into the resolver's shape. */
  async function loadVendorCandidates(accountId: string, vendorId: string, costCode: string, mode: string, onDate: string): Promise<RateCandidate[]> {
    const r = await run(
      `select v.id, v.cost_code, v.origin_location_id, v.destination_location_id, v.rate_basis::text as rate_basis,
              v.rate_paise, v.percent_bp, v.percent_of_cost_code, v.minimum_charge_paise,
              to_char(v.effective_from, 'YYYY-MM-DD') as eff_from, to_char(v.effective_to, 'YYYY-MM-DD') as eff_to,
              pv.vendor_code
         from public.vendor_rates v
         join public.partner_vendors pv on pv.id = v.vendor_id
        where v.account_id = $1 and v.vendor_id = $2 and v.cost_code = $3
          and v.is_active and pv.is_active
          and (v.mode is null or v.mode = $4::public.transport_mode)
          and v.effective_from <= $5::date and (v.effective_to is null or v.effective_to >= $5::date)`,
      [accountId, vendorId, costCode, mode, onDate]);
    if (r.rows.length === 0) return [];
    const brackets = (await run(
      `select b.* from public.domestic_rate_weight_brackets b
        where b.account_id = $1 and b.is_active and b.vendor_rate_id = any($2::uuid[])`,
      [accountId, r.rows.map((x: any) => x.id)])).rows;
    return r.rows.map((x: any) => ({
      id: x.id,
      label: `${x.vendor_code}/${x.cost_code}`,
      key: x.cost_code,
      originLocationId: x.origin_location_id,
      destinationLocationId: x.destination_location_id,
      basis: x.rate_basis,
      ratePaise: x.rate_paise === null ? null : Number(x.rate_paise),
      percentBp: x.percent_bp === null ? null : Number(x.percent_bp),
      percentOfKey: x.percent_of_cost_code,
      minimumChargePaise: x.minimum_charge_paise === null ? null : Number(x.minimum_charge_paise),
      effectiveFrom: x.eff_from,
      effectiveTo: x.eff_to,
      brackets: bracketsOf(brackets, 'vendor_rate_id', x.id),
    })) as RateCandidate[];
  }

  /** The description a priced line carries onto the invoice. Diagnostics stay off the customer's paper. */
  function describe(displayName: string, p: PricedRate): string {
    if (p.minimumApplied) return `${displayName} (minimum charge)`;
    if (p.bracketName) return `${displayName} (slab ${p.bracketName})`;
    if (p.basis === 'percentage') return `${displayName} (${p.note})`;
    return displayName;
  }

  async function today(): Promise<string> {
    return (await run(`select to_char(current_date, 'YYYY-MM-DD') as d`, [])).rows[0].d as string;
  }

  const svc = {
    /* ─────────────────── sell side · catalogue ─────────────────── */

    async listRateCards(accountId: string, opts: { customerId?: string; mode?: string; activeOnly?: boolean } = {}) {
      await assertAny(accountId, RATE_CARD_READ_PERMISSIONS);
      const cards = (await run(
        `select c.*, cr.customer_name,
                (select count(*) from public.customer_rate_lines l where l.rate_card_id = c.id and l.is_active) as line_count
           from public.customer_rate_cards c
           join public.customer_relationships cr on cr.id = c.customer_id
          where c.account_id = $1
            and ($2::uuid is null or c.customer_id = $2::uuid)
            and ($3::text is null or c.mode = $3::public.transport_mode)
            and ($4::boolean is not true or c.is_active)
          order by cr.customer_name, c.card_code`,
        [accountId, opts.customerId ?? null, opts.mode ?? null, opts.activeOnly ?? false])).rows;
      return cards.map(moneyRow);
    },

    async listRateLines(accountId: string, rateCardId: string) {
      await assertAny(accountId, RATE_CARD_READ_PERMISSIONS);
      const card = (await run(`select id from public.customer_rate_cards where id = $1 and account_id = $2`, [rateCardId, accountId])).rows[0];
      if (!card) throw new RateCardNotFoundError(rateCardId);
      const lines = (await run(
        `select l.*, o.location_code as origin_code, d.location_code as destination_code
           from public.customer_rate_lines l
           left join public.locations o on o.id = l.origin_location_id
           left join public.locations d on d.id = l.destination_location_id
          where l.rate_card_id = $1 and l.account_id = $2 order by l.charge_code`,
        [rateCardId, accountId])).rows;
      const brackets = (await run(
        `select * from public.domestic_rate_weight_brackets
          where account_id = $1 and customer_rate_line_id = any($2::uuid[]) order by weight_from_kg`,
        [accountId, lines.map((l: any) => l.id)])).rows;
      return lines.map((l: any) => ({
        ...moneyRow(l),
        brackets: brackets.filter((b: any) => b.customer_rate_line_id === l.id).map(moneyRow),
      }));
    },

    async createRateCard(input: CreateRateCard) {
      const p = CreateRateCardSchema.parse(input);
      await assertAny(p.accountId, RATE_CARD_WRITE_PERMISSIONS);
      const cust = (await run(`select id from public.customer_relationships where id = $1 and lsp_account_id = $2`, [p.customerId, p.accountId])).rows[0];
      if (!cust) throw new CustomerNotFoundError(p.customerId);
      const r = await run(
        `insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode, effective_from, effective_to, notes, created_by)
         values ($1,$2,$3,$4,$5::public.transport_mode, coalesce($6::date, current_date), $7::date, $8, (select auth.uid()))
         returning *`,
        [p.accountId, p.customerId, p.cardCode, p.cardName, p.mode, p.effectiveFrom ?? null, p.effectiveTo ?? null, p.notes ?? null]);
      return moneyRow(r.rows[0]);
    },

    async addRateLine(input: AddRateLine) {
      const p = AddRateLineSchema.parse(input);
      await assertAny(p.accountId, RATE_CARD_WRITE_PERMISSIONS);
      const card = (await run(`select id from public.customer_rate_cards where id = $1 and account_id = $2`, [p.rateCardId, p.accountId])).rows[0];
      if (!card) throw new RateCardNotFoundError(p.rateCardId);
      // A card may only price charge codes this account has configured: a typo on a rate card
      // would otherwise reach an invoice as an untaxable line (ADR-011).
      const attrs = await taxAttributes(p.accountId);
      if (!attrs.has(p.chargeCode)) throw new UnknownChargeCodeError(p.chargeCode);
      if (p.rateBasis === 'percentage' && p.percentOfChargeCode && !attrs.has(p.percentOfChargeCode)) {
        throw new UnknownChargeCodeError(p.percentOfChargeCode);
      }
      const r = await run(
        `insert into public.customer_rate_lines
           (account_id, rate_card_id, charge_code, origin_location_id, destination_location_id, rate_basis,
            rate_paise, percent_bp, percent_of_charge_code, minimum_charge_paise, effective_from, effective_to, notes, created_by)
         values ($1,$2,$3,$4,$5,$6::public.domestic_rate_basis,$7,$8,$9,$10,$11::date,$12::date,$13,(select auth.uid()))
         returning *`,
        [p.accountId, p.rateCardId, p.chargeCode, p.originLocationId ?? null, p.destinationLocationId ?? null, p.rateBasis,
         p.ratePaise ?? null, p.percentBp ?? null, p.percentOfChargeCode ?? null, p.minimumChargePaise ?? null,
         p.effectiveFrom ?? null, p.effectiveTo ?? null, p.notes ?? null]);
      const line = moneyRow(r.rows[0]);
      for (const b of p.brackets ?? []) {
        await run(
          `insert into public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, bracket_name, weight_from_kg, weight_to_kg, rate_paise, minimum_charge_paise)
           values ($1,$2,$3,$4,$5,$6,$7)`,
          [p.accountId, line.id, b.name ?? null, b.weightFromKg, b.weightToKg ?? null, b.ratePaise, b.minimumChargePaise ?? null]);
      }
      return line;
    },

    /* ─────────────────── sell side · resolve and apply ─────────────────── */

    /**
     * What the card WOULD produce, with nothing written. The screen behind the proposal's
     * "charges auto-populate" needs to show the operator the numbers before they exist.
     */
    async resolvePreview(args: {
      accountId: string; customerId: string; mode: string;
      originLocationId?: string | null; destinationLocationId?: string | null;
      chargeableWeightKg: number; onDate?: string;
    }) {
      await assertAny(args.accountId, RATE_PREVIEW_PERMISSIONS);
      const onDate = args.onDate ?? await today();
      const candidates = await loadSellCandidates(args.accountId, args.customerId, args.mode, onDate);
      const criteria = {
        originLocationId: args.originLocationId ?? null,
        destinationLocationId: args.destinationLocationId ?? null,
        onDate,
      };
      const selected = selectRateLines(candidates, criteria);
      const priced = selected.size === 0 ? [] : priceAll(selected, { chargeableWeightKg: args.chargeableWeightKg });
      return {
        on_date: onDate,
        chargeable_weight_kg: args.chargeableWeightKg,
        candidates_considered: candidates.length,
        lines: priced.map((p) => ({
          charge_code: p.key, rate_line_id: p.rateLineId, rate_line: p.label, basis: p.basis,
          quantity: p.quantity, unit: p.unit, rate_paise: p.ratePaise, amount_paise: p.amountPaise,
          minimum_applied: p.minimumApplied, bracket: p.bracketName, note: p.note,
        })),
        total_paise: priced.reduce((s, p) => s + p.amountPaise, 0),
      };
    },

    /**
     * AT-COM-010 · resolve the LR's own facts against the customer's card and WRITE the charge
     * lines, `is_auto_rated = true` and `rate_source = rate_line:<uuid>`. No human input.
     *
     * `replace` discards the auto-rated lines and re-creates them; a line an operator overrode
     * (is_auto_rated = false, override_reason set) is never touched, and neither is a hand-typed
     * one. That is what makes re-rating after the airline confirms a weight safe to run.
     */
    async applyRateCard(args: { accountId: string; lrId: string; replace?: boolean; onDate?: string }): Promise<RatingOutcome> {
      await assertAny(args.accountId, RATE_APPLY_PERMISSIONS);
      const lr = await loadLr(args.accountId, args.lrId);
      const base = { lrId: lr.id, lrNumber: lr.lr_number, applied: 0, replaced: 0, preserved: [] as string[], weight: null, rateCardId: null, rateCardCode: null, lines: [] };
      if (INVOICED_STATES.has(lr.status)) throw new LrAlreadyInvoicedError(lr.lr_number, lr.status);
      if (!lr.billing_customer_id) return { ...base, skipped: 'no_billing_customer' };

      const onDate = args.onDate ?? (lr.lr_date ? String(lr.lr_date) : await today());
      const candidates = await loadSellCandidates(args.accountId, lr.billing_customer_id, lr.mode, onDate);
      if (candidates.length === 0) return { ...base, skipped: 'no_rate_card' };

      const selected = selectRateLines(candidates, {
        originLocationId: lr.origin_location_id, destinationLocationId: lr.destination_location_id, onDate,
      });
      if (selected.size === 0) return { ...base, skipped: 'no_line_matches_lane' };

      const existing = (await run(
        `select id, line_no, charge_code, is_auto_rated, override_reason from public.lr_charge_lines
          where account_id = $1 and house_record_id = $2`,
        [args.accountId, lr.id])).rows;
      const existingAuto = existing.filter((x: any) => x.is_auto_rated && x.override_reason === null);
      if (existingAuto.length > 0 && !args.replace) throw new AlreadyRatedError(lr.lr_number, existingAuto.length);

      // A charge code a human has already spoken for - typed by hand, or auto-rated and then
      // overridden - is NOT re-applied. Without this, re-rating an LR after an override adds a
      // SECOND line for the same charge code and the customer is billed for it twice; that is
      // what the first run of this suite did before the rule existed.
      const humanCodes = new Set<string>(existing.filter((x: any) => !x.is_auto_rated || x.override_reason !== null).map((x: any) => x.charge_code));

      const weight = await resolveWeight(args.accountId, lr);
      const pricedAll = priceAll(selected, { chargeableWeightKg: weight.weightKg });
      const preserved = pricedAll.filter((p) => humanCodes.has(p.key)).map((p) => p.key);
      const priced = pricedAll.filter((p) => !humanCodes.has(p.key));
      const attrs = await taxAttributes(args.accountId);
      for (const p of priced) if (!attrs.has(p.key)) throw new UnknownChargeCodeError(p.key);

      let replaced = 0;
      if (existingAuto.length > 0) {
        const del = await run(
          `delete from public.lr_charge_lines
            where account_id = $1 and house_record_id = $2 and is_auto_rated and override_reason is null returning id`,
          [args.accountId, lr.id]);
        replaced = del.rows.length;
      }

      // Lines print in the catalogue's own order (charge_tax_attributes.sort_order), so freight
      // comes before handling comes before the disbursement, exactly as the invoice reads.
      priced.sort((a, b) => Number(attrs.get(a.key).sort_order) - Number(attrs.get(b.key).sort_order) || a.key.localeCompare(b.key));
      let lineNo = Number((await run(
        `select coalesce(max(line_no), 0) as n from public.lr_charge_lines where house_record_id = $1`, [lr.id])).rows[0].n);

      const written: any[] = [];
      for (const p of priced) {
        const attr = attrs.get(p.key);
        lineNo += 1;
        const r = await run(
          `insert into public.lr_charge_lines
             (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit,
              rate_paise, amount_paise, is_auto_rated, rate_source, created_by)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12,(select auth.uid()))
           returning *`,
          [args.accountId, lr.id, lineNo, p.key, describe(attr.display_name, p),
           attr.sac_code, attr.is_disbursement, p.quantity, p.unit, p.ratePaise, p.amountPaise, `rate_line:${p.rateLineId}`]);
        written.push(moneyRow(r.rows[0]));
      }

      const card = candidates[0] as any;
      return {
        lrId: lr.id, lrNumber: lr.lr_number, applied: written.length, replaced, preserved, skipped: null,
        weight, rateCardId: card.cardId ?? null, rateCardCode: card.cardCode ?? null, lines: written,
      };
    },

    /**
     * docs/01 §9 step 6 · "any line may be overridden by a user; the override must be logged".
     * The reason is not optional here, and it is not optional in the database either
     * (migration 016's lr_charge_lines_override_logged CHECK).
     */
    async overrideChargeLine(args: {
      accountId: string; chargeLineId: string; overrideReason: string;
      quantity?: number; ratePaise?: number; amountPaise?: number; description?: string;
    }) {
      await assertAny(args.accountId, OVERRIDE_PERMISSIONS);
      if (!args.overrideReason || !String(args.overrideReason).trim()) throw new MissingOverrideReasonError();
      const line = (await run(
        `select cl.*, hr.lr_number, hr.status::text as status from public.lr_charge_lines cl
           join public.house_records hr on hr.id = cl.house_record_id
          where cl.id = $1 and cl.account_id = $2`, [args.chargeLineId, args.accountId])).rows[0];
      if (!line) throw new ChargeLineNotFoundError(args.chargeLineId);
      if (INVOICED_STATES.has(line.status)) throw new LrAlreadyInvoicedError(line.lr_number, line.status);

      const quantity = args.quantity ?? Number(line.quantity);
      const ratePaise = args.ratePaise ?? Number(line.rate_paise);
      const amountPaise = args.amountPaise ?? Math.round(quantity * ratePaise);
      const r = await run(
        `update public.lr_charge_lines
            set quantity = $3, rate_paise = $4, amount_paise = $5,
                description = coalesce($6, description),
                is_auto_rated = false, override_reason = $7, rate_source = 'manual-override',
                last_modified = now()
          where id = $1 and account_id = $2 returning *`,
        [args.chargeLineId, args.accountId, quantity, ratePaise, amountPaise, args.description ?? null, String(args.overrideReason).trim()]);
      return moneyRow(r.rows[0]);
    },

    /* ─────────────────── buy side ─────────────────── */

    async listVendors(accountId: string, opts: { category?: string; activeOnly?: boolean } = {}) {
      await assertAny(accountId, VENDOR_READ_PERMISSIONS);
      // `category` is the enum public.vendor_category since migration 078 (AT-COM-004), so
      // `v.category = $2::text` no longer has an operator - it is a 500, and it was, until the
      // suite ran. Two ways out; this is the one that keeps the index. Casting the COLUMN to text
      // would also compile, and would put (account_id, category, valid_from, valid_to) out of
      // reach for the only query that exists to use it. So the PARAMETER is cast instead, and an
      // unknown category is refused here as a 400 rather than reaching postgres as a 22P02.
      const category = opts.category == null ? null : VendorCategorySchema.parse(opts.category);
      const r = await run(
        `select v.*, (select count(*) from public.vendor_rates r where r.vendor_id = v.id and r.is_active) as rate_count
           from public.partner_vendors v
          where v.account_id = $1 and ($2::text is null or v.category = $2::public.vendor_category)
            and ($3::boolean is not true or v.is_active)
          order by v.category, v.vendor_name`,
        [accountId, category, opts.activeOnly ?? false]);
      return r.rows.map(moneyRow);
    },

    async listVendorRates(accountId: string, opts: { vendorId?: string; costCode?: string } = {}) {
      await assertAny(accountId, VENDOR_READ_PERMISSIONS);
      const r = await run(
        `select r.*, v.vendor_code, v.vendor_name, v.category,
                o.location_code as origin_code, d.location_code as destination_code
           from public.vendor_rates r
           join public.partner_vendors v on v.id = r.vendor_id
           left join public.locations o on o.id = r.origin_location_id
           left join public.locations d on d.id = r.destination_location_id
          where r.account_id = $1
            and ($2::uuid is null or r.vendor_id = $2::uuid)
            and ($3::text is null or r.cost_code = $3)
          order by v.vendor_name, r.cost_code, r.effective_from desc`,
        [accountId, opts.vendorId ?? null, opts.costCode ?? null]);
      return r.rows.map(moneyRow);
    },

    async createVendor(input: CreateVendor) {
      const p = CreateVendorSchema.parse(input);
      await assertAny(p.accountId, VENDOR_WRITE_PERMISSIONS);
      const r = await run(
        `insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, carrier_id, contact_email, gstin, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,(select auth.uid())) returning *`,
        [p.accountId, p.vendorCode, p.vendorName, p.category, p.carrierId ?? null, p.contactEmail ?? null, p.gstin ?? null]);
      return moneyRow(r.rows[0]);
    },

    async addVendorRate(input: AddVendorRate) {
      const p = AddVendorRateSchema.parse(input);
      await assertAny(p.accountId, VENDOR_WRITE_PERMISSIONS);
      const v = (await run(`select id from public.partner_vendors where id = $1 and account_id = $2`, [p.vendorId, p.accountId])).rows[0];
      if (!v) throw new VendorNotFoundError(p.vendorId);
      const r = await run(
        `insert into public.vendor_rates
           (account_id, vendor_id, cost_code, mode, origin_location_id, destination_location_id, rate_basis,
            rate_paise, percent_bp, percent_of_cost_code, minimum_charge_paise, effective_from, effective_to, contract_reference, created_by)
         values ($1,$2,$3,$4::public.transport_mode,$5,$6,$7::public.domestic_rate_basis,$8,$9,$10,$11,
                 coalesce($12::date, current_date),$13::date,$14,(select auth.uid()))
         returning *`,
        [p.accountId, p.vendorId, p.costCode, p.mode ?? null, p.originLocationId ?? null, p.destinationLocationId ?? null, p.rateBasis,
         p.ratePaise ?? null, p.percentBp ?? null, p.percentOfCostCode ?? null, p.minimumChargePaise ?? null,
         p.effectiveFrom ?? null, p.effectiveTo ?? null, p.contractReference ?? null]);
      const rate = moneyRow(r.rows[0]);
      for (const b of p.brackets ?? []) {
        await run(
          `insert into public.domestic_rate_weight_brackets (account_id, vendor_rate_id, bracket_name, weight_from_kg, weight_to_kg, rate_paise, minimum_charge_paise)
           values ($1,$2,$3,$4,$5,$6,$7)`,
          [p.accountId, rate.id, b.name ?? null, b.weightFromKg, b.weightToKg ?? null, b.ratePaise, b.minimumChargePaise ?? null]);
      }
      return rate;
    },

    /**
     * AT-COM-013 · "auto cost application when a vendor is assigned" (proposal module 4).
     * One assignment is a (cost code, vendor) pair: the airline for the air leg, the transporter
     * for the pickup, and so on. Each resolves against that vendor's own rates by the same
     * precedence as the sell side, and lands as an `lr_cost_lines` row carrying the vendor and
     * `rate_source = vendor_rate:<uuid>`.
     */
    async applyVendorRates(args: {
      accountId: string; lrId: string; replace?: boolean; onDate?: string;
      assignments: ReadonlyArray<{ costCode: string; vendorId: string }>;
    }) {
      await assertAny(args.accountId, RATE_APPLY_PERMISSIONS);
      const lr = await loadLr(args.accountId, args.lrId);
      const onDate = args.onDate ?? (lr.lr_date ? String(lr.lr_date) : await today());
      const weight = await resolveWeight(args.accountId, lr);

      if (args.replace) {
        await run(
          `delete from public.lr_cost_lines
            where account_id = $1 and house_record_id = $2 and is_auto_rated and override_reason is null`,
          [args.accountId, lr.id]);
      }
      let lineNo = Number((await run(
        `select coalesce(max(line_no), 0) as n from public.lr_cost_lines where house_record_id = $1`, [lr.id])).rows[0].n);

      const written: any[] = [];
      const skipped: Array<{ cost_code: string; vendor_id: string; reason: string }> = [];
      for (const a of args.assignments) {
        const vendor = (await run(`select * from public.partner_vendors where id = $1 and account_id = $2`, [a.vendorId, args.accountId])).rows[0];
        if (!vendor) throw new VendorNotFoundError(a.vendorId);
        const candidates = await loadVendorCandidates(args.accountId, a.vendorId, a.costCode, lr.mode, onDate);
        if (candidates.length === 0) { skipped.push({ cost_code: a.costCode, vendor_id: a.vendorId, reason: 'no_vendor_rate' }); continue; }
        const selected = selectRateLines(candidates, {
          originLocationId: lr.origin_location_id, destinationLocationId: lr.destination_location_id, onDate,
        });
        if (selected.size === 0) { skipped.push({ cost_code: a.costCode, vendor_id: a.vendorId, reason: 'no_rate_matches_lane' }); continue; }
        const priced = priceAll(selected, { chargeableWeightKg: weight.weightKg });
        for (const p of priced) {
          lineNo += 1;
          const r = await run(
            `insert into public.lr_cost_lines
               (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise,
                carrier_id, vendor_id, vendor_name, incurred_on, is_auto_rated, rate_source, created_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,true,$14,(select auth.uid()))
             returning *`,
            [args.accountId, lr.id, lineNo, p.key,
             `${vendor.vendor_name}${p.minimumApplied ? ' (minimum charge)' : p.bracketName ? ` (slab ${p.bracketName})` : ''}`,
             p.quantity, p.unit, p.ratePaise, p.amountPaise, vendor.carrier_id ?? null, vendor.id, vendor.vendor_name,
             onDate, `vendor_rate:${p.rateLineId}`]);
          written.push(moneyRow(r.rows[0]));
        }
      }
      return { lrId: lr.id, lrNumber: lr.lr_number, applied: written.length, skipped, weight, lines: written };
    },

    /* ─────────────────── the number the whole thing exists for ─────────────────── */

    /**
     * docs/01 §11 · GP, derived and never stored. Identical arithmetic to
     * chargeLineService.grossProfit; what is different after this lane is the INPUT: both sides
     * are now resolved from agreed rates rather than typed, and `sources` says so.
     *
     * TRZ-MONEY · it now REFUSES rather than answering a seat that cannot see cost. Before this
     * guard the method was silently truthful about the wrong thing: RLS filtered `lr_cost_lines`
     * to nothing and the arithmetic returned revenue-minus-zero, so an `lsp_viewer` opening
     * BLIS/MAA/26/000940 was told GP was +2966.00 at 100% when it is -92.00 at -3.1%. Thirteen of
     * the twenty-five platform roles pass dom064's sell gate and fail dom084's cost gate; every
     * one of them would have been shown a fabricated margin. See COST_VISIBILITY_PERMISSIONS.
     */
    async grossProfit(accountId: string, lrId: string) {
      await assertCostVisible(run, accountId);
      const charges = (await run(
        `select amount_paise, is_disbursement, is_auto_rated, rate_source from public.lr_charge_lines
          where account_id = $1 and house_record_id = $2 order by line_no`, [accountId, lrId])).rows;
      const costs = (await run(
        `select amount_paise, is_auto_rated, rate_source from public.lr_cost_lines
          where account_id = $1 and house_record_id = $2 order by line_no`, [accountId, lrId])).rows;
      const gp = calculateGrossProfit(
        charges.map((l: any) => ({ amount: num(l.amount_paise), isDisbursement: !!l.is_disbursement })),
        costs.map((l: any) => ({ amount: num(l.amount_paise) })),
      );
      return {
        revenue_paise: gp.revenue, cost_paise: gp.cost, gross_profit_paise: gp.grossProfit,
        gp_pct: gp.grossProfitPct === null ? null : Math.round(gp.grossProfitPct * 100) / 100,
        sources: {
          sell_lines: charges.length,
          sell_auto_rated: charges.filter((l: any) => l.is_auto_rated).length,
          buy_lines: costs.length,
          buy_auto_rated: costs.filter((l: any) => l.is_auto_rated).length,
          rate_sources: [...new Set([...charges, ...costs].map((l: any) => String(l.rate_source ?? 'manual').split(':')[0]))].sort(),
        },
      };
    },

    /* ─────────── TRZ-MONEY · AT-FIN-023 + AT-DECA-004 · the ops desk's money panel ─────────── */

    /** Does this session's own authority reach cost? The same question dom084's policy asks. */
    costVisible: (accountId: string) => costIsVisible(run, accountId),

    /**
     * Everything the LR-detail money panel renders, resolved ONCE and gated ONCE.
     *
     * The shape is deliberately asymmetric with what a naive route would return: when the caller
     * cannot see cost, `cost_lines` and `gross_profit` are ABSENT, not empty and not zero. An
     * empty array reads as "this shipment had no costs" and a zero GP reads as "we broke even";
     * both are statements about the shipment, and neither is true. `cost_visible: false` is a
     * statement about the SEAT, which is the only thing the server actually knows.
     *
     * `sell_visible` exists for the same reason one level up: a field seat (driver, airport,
     * delivery) fails dom064's gate on `lr_charge_lines` too and reads zero rows, so the panel
     * must be able to say "not shown to this seat" rather than draw an empty sell table.
     *
     * AT-DECA-004 · every line carries its PROVENANCE, resolved to something an operator can
     * read: `rate_line:<uuid>` becomes the rate card's own code and line label, `vendor_rate:<uuid>`
     * becomes the vendor rate's cost code, `manual` stays "typed by hand". A `left join` because a
     * source may name a rate line that has since been deleted, and the panel must still print the
     * amount rather than drop the row.
     */
    async ratingFor(accountId: string, lrId: string) {
      const lr = await loadLr(accountId, lrId);
      const sellVisible = await sellIsVisible(run, accountId);
      const costVisible = await costIsVisible(run, accountId);

      const charges = sellVisible ? (await run(
        `select cl.*, rc.card_code as rate_card_code, rc.card_name as rate_card_name,
                rl.charge_code as rate_line_charge_code, rl.rate_basis as rate_line_basis
           from public.lr_charge_lines cl
           left join public.customer_rate_lines rl
                  on rl.id::text = nullif(split_part(cl.rate_source, ':', 2), '')
                 and cl.rate_source like 'rate_line:%'
           left join public.customer_rate_cards rc on rc.id = rl.rate_card_id
          where cl.account_id = $1 and cl.house_record_id = $2
          order by cl.line_no`, [accountId, lr.id])).rows.map(moneyRow) : [];

      const costs = costVisible ? (await run(
        `select cl.*, pv.vendor_code, pv.category::text as vendor_category,
                vr.cost_code as vendor_rate_cost_code, vr.rate_basis as vendor_rate_basis
           from public.lr_cost_lines cl
           left join public.partner_vendors pv on pv.id = cl.vendor_id
           left join public.vendor_rates vr
                  on vr.id::text = nullif(split_part(cl.rate_source, ':', 2), '')
                 and cl.rate_source like 'vendor_rate:%'
          where cl.account_id = $1 and cl.house_record_id = $2
          order by cl.line_no`, [accountId, lr.id])).rows.map(moneyRow) : [];

      return {
        lr_number: lr.lr_number,
        status: lr.status,
        sell_visible: sellVisible,
        cost_visible: costVisible,
        cost_permissions: [...COST_VISIBILITY_PERMISSIONS],
        ...(sellVisible ? { charge_lines: charges } : {}),
        ...(costVisible ? { cost_lines: costs } : {}),
        ...(costVisible ? { gross_profit: await svc.grossProfit(accountId, lr.id) } : {}),
      };
    },

    /* exported for the tests, the routes and autoRateNewLr */
    resolveWeight: (accountId: string, lr: any) => resolveWeight(accountId, lr),
    loadLr: (accountId: string, lrId: string) => loadLr(accountId, lrId),
    loadSellCandidates,
    loadVendorCandidates,
  };
  return svc;
}

/* ------------------------------------------------------------------ the LR-creation hook */

export interface AutoRateResult {
  readonly applied: number;
  readonly rate_card: string | null;
  readonly chargeable_weight_kg: number | null;
  readonly weight_basis: WeightBasis | null;
  readonly skipped: string | null;
  readonly error?: string;
}

/**
 * AT-COM-010 · "When a shipment is created, charges auto-populate from the rate card."
 *
 * Called by the CreateDraftLR command (packages/demo-api/routes/com.ts documents the on-demand
 * route; this is the automatic half). It runs on the command's own transaction, as the operator's
 * own session, so it writes nothing the operator could not have written by hand.
 *
 * DELIBERATELY NON-FATAL. A pricing problem - an ambiguous card, a weight outside every slab, a
 * charge code the catalogue does not carry - must not stop an operator creating a shipment. The
 * outcome is REPORTED on the command result and in the log line instead, and the explicit
 * `POST /com/lrs/:id/apply-rate-card` route throws the same errors loudly for the person whose job
 * it is to fix the card. Refusing an LR because finance mis-typed a rate would be the wrong
 * trade: the goods are already on the dock.
 *
 * A genuinely unexpected failure (a broken connection, a missing table) is NOT swallowed: only
 * the typed pricing errors are, and each is named on the result.
 */
export async function autoRateNewLr(run: QueryRunner, accountId: string, lrId: string): Promise<AutoRateResult> {
  const svc = createRateCardService(run);
  try {
    const out = await svc.applyRateCard({ accountId, lrId });
    return {
      applied: out.applied, rate_card: out.rateCardCode, skipped: out.skipped,
      chargeable_weight_kg: out.weight?.weightKg ?? null, weight_basis: out.weight?.basis ?? null,
    };
  } catch (e: any) {
    const named = ['AmbiguousRateError', 'AmbiguousBracketError', 'NoMatchingBracketError', 'PercentageBaseMissingError',
      'ChainedPercentageError', 'InvalidRateDateError', 'UnknownChargeCodeError', 'NoWeightError',
      'PermissionDeniedError', 'AlreadyRatedError', 'MissingConfigValueError'];
    if (!named.includes(e?.name)) throw e;
    return { applied: 0, rate_card: null, chargeable_weight_kg: null, weight_basis: null, skipped: e.name, error: String(e.message) };
  }
}
