/**
 * TRZ-COM lane routes · the Rate Card module and the Partner Network over the demo API.
 *
 *   GET  /com/rate-cards?customer=<uuid>&mode=<air_a2a|air_d2d>&active=1
 *   GET  /com/rate-cards/:id/lines
 *   POST /com/rate-cards                       { customer_id, card_code, card_name, mode, effective_from?, effective_to?, notes? }
 *   POST /com/rate-cards/:id/lines             { charge_code, rate_basis, rate_paise?, percent_bp?, percent_of_charge_code?,
 *                                                origin_location_id?, destination_location_id?, minimum_charge_paise?,
 *                                                effective_from?, effective_to?, brackets?: [{ name, weight_from_kg, weight_to_kg, rate_paise, minimum_charge_paise }] }
 *   GET  /com/vendors?category=<airline|pickup_transport|delivery_transport|interbranch|destination_agent|terminal_handling>&active=1
 *   POST /com/vendors                          { vendor_code, vendor_name, category, carrier_id?, contact_email?, gstin? }
 *   GET  /com/vendor-rates?vendor=<uuid>&cost_code=<AIR_FREIGHT|...>
 *   POST /com/vendor-rates                     { vendor_id, cost_code, rate_basis, ... , brackets?: [...] }
 *   POST /com/resolve-preview                  { customer_id, mode, origin_location_id?, destination_location_id?, chargeable_weight_kg?, lr_id?, on_date? }
 *   POST /com/lrs/:id/apply-rate-card          { replace?, on_date? }
 *   POST /com/lrs/:id/apply-vendor-rates       { assignments: [{ cost_code, vendor_id }], replace?, on_date? }
 *   POST /com/lrs/:id/charge-lines/:lineId/override  { override_reason, quantity?, rate_paise?,
 *                                                      amount_paise?, description? }
 *   POST /com/lrs/:id/charge-lines              { charge_code, description?, quantity?, unit?, rate_paise,
 *                                                  amount_paise?, override_reason?, is_auto_rated?, rate_source? }
 *   POST /com/lrs/:id/cost-lines                 { cost_code, description, quantity?, unit?, rate_paise,
 *                                                  amount_paise?, carrier_id?, vendor_name?, vendor_reference?,
 *                                                  incurred_on? } - accepted after invoicing too (flagged is_late,
 *                                                  emits GP_RESTATED)
 *   GET  /com/lrs/:id/rating                   the priced sell and buy lines of one LR, with GP
 *                                              (the ops LR-detail money panel; `cost_lines` and
 *                                              `gross_profit` are ABSENT for a seat without
 *                                              costs.view / partners.manage - see ratingFor)
 *
 * Every access runs inside asUser(sess, ...) as the caller's authenticated session: RLS and
 * has_permission apply exactly as on the platform. Three permission tiers, enforced in the
 * service and visible here only as 403s: APPLYING an approved rate needs the manual-pricing
 * permissions (CR-36, TRZ-195; it was the widest tier until 18 Oct), previewing one writes nothing
 * and stays wider, SETTING a card or a vendor and OVERRIDING a priced line are their own tiers.
 *
 * NOTHING HERE IS CUSTOMER-FACING. `/com/vendors`, `/com/vendor-rates` and the cost half of
 * `/com/lrs/:id/rating` are buy-side (docs/01 §10, CONF-07): they are reachable only by a session
 * that belongs to the LSP's own account, and the negative suite
 * (packages/domain/tests/buySideConfidentiality.test.ts) enumerates this file's endpoints from
 * source and fails if one of them is ever classified customer-reachable without the proof to match.
 */
import type { LaneMount } from '../server';
import {
  createRateCardService, PermissionDeniedError, LrNotFoundError, RateCardNotFoundError, ChargeLineNotFoundError,
  CustomerNotFoundError, VendorNotFoundError, NoBillingCustomerError, LrAlreadyInvoicedError, AlreadyRatedError,
  UnknownChargeCodeError, MissingOverrideReasonError, NoWeightError,
} from '../../domain/src/rateCardService';
import {
  AmbiguousRateError, AmbiguousBracketError, NoMatchingBracketError,
  PercentageBaseMissingError, ChainedPercentageError, InvalidRateDateError,
} from '../../domain/src/rateResolver';
import { CostNotVisibleError } from '../../domain/src/grossProfit';
import {
  createChargeLineService,
  PermissionDeniedError as ChargePermissionDeniedError,
  LrNotFoundError as ChargeLrNotFoundError,
  LrAlreadyInvoicedError as ChargeLrAlreadyInvoicedError,
  UnknownChargeCodeError as ChargeUnknownChargeCodeError,
  OverrideReasonRequiredError,
  UnsupportedConfigError,
} from '../../domain/src/chargeLineService';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CARD_LINES = new RegExp(`^/com/rate-cards/(${UUID})/lines$`);
const APPLY_SELL = new RegExp(`^/com/lrs/(${UUID})/apply-rate-card$`);
const OVERRIDE_LINE = new RegExp(`^/com/lrs/(${UUID})/charge-lines/(${UUID})/override$`);
const APPLY_BUY = new RegExp(`^/com/lrs/(${UUID})/apply-vendor-rates$`);
const RATING = new RegExp(`^/com/lrs/(${UUID})/rating$`);
const CHARGE_LINES = new RegExp(`^/com/lrs/(${UUID})/charge-lines$`);
const COST_LINES = new RegExp(`^/com/lrs/(${UUID})/cost-lines$`);

/**
 * A misconfigured rate card is a 409, not a 500: the operator can fix it, and the message names
 * exactly what to fix. An ambiguity is the loudest of them, because the alternative to failing
 * here is billing a customer at a rate nobody agreed.
 */
function statusFor(e: any): number | null {
  if (e?.name === 'ZodError') return 400;
  if (e instanceof PermissionDeniedError || e instanceof CostNotVisibleError || e instanceof ChargePermissionDeniedError) return 403;
  if (e instanceof LrNotFoundError || e instanceof RateCardNotFoundError || e instanceof ChargeLineNotFoundError
    || e instanceof CustomerNotFoundError || e instanceof VendorNotFoundError || e instanceof ChargeLrNotFoundError) return 404;
  if (e instanceof AmbiguousRateError || e instanceof AmbiguousBracketError || e instanceof NoMatchingBracketError
    || e instanceof PercentageBaseMissingError || e instanceof ChainedPercentageError || e instanceof InvalidRateDateError
    || e instanceof NoBillingCustomerError || e instanceof LrAlreadyInvoicedError || e instanceof AlreadyRatedError
    || e instanceof UnknownChargeCodeError || e instanceof MissingOverrideReasonError || e instanceof NoWeightError
    || e instanceof ChargeLrAlreadyInvoicedError || e instanceof ChargeUnknownChargeCodeError
    || e instanceof OverrideReasonRequiredError || e instanceof UnsupportedConfigError) return 409;
  return null;
}

/**
 * `...opt('originLocationId', b.origin_location_id)` · an optional field, present only when the
 * caller sent one, because `exactOptionalPropertyTypes` means `{ x: undefined }` is not the same
 * as `{}`. The KEY is passed explicitly: an earlier version of this helper took only the value
 * and used shorthand, which silently spread a property literally named `v` into every payload,
 * so every optional field was dropped and a lane-specific rate card resolved to its wildcard.
 * TypeScript cannot catch that (a spread does no excess-property check); the route smoke test did.
 */
const opt = <K extends string, T>(key: K, v: T | null | undefined): Record<K, T> | {} =>
  (v === null || v === undefined ? {} : ({ [key]: v } as Record<K, T>));

export const mountCom: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/com/')) return false;
  const svcIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) => createRateCardService((sql, params) => q(sql, params));
  const chargeIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) => createChargeLineService((sql, params) => q(sql, params));
  const body = async () => JSON.parse((await readBody(req)) || '{}');

  try {
    /* ───────────────── sell side · the catalogue ───────────────── */

    if (req.method === 'GET' && url.pathname === '/com/rate-cards') {
      const cards = await asUser(sess, (q) => svcIn(q).listRateCards(sess.account_id, {
        ...(url.searchParams.get('customer') ? { customerId: url.searchParams.get('customer')! } : {}),
        ...(url.searchParams.get('mode') ? { mode: url.searchParams.get('mode')! } : {}),
        activeOnly: url.searchParams.get('active') === '1',
      }));
      rec(`COM      rate-cards -> ${cards.length}`);
      json(res, 200, { rate_cards: cards });
      return true;
    }

    const cl = CARD_LINES.exec(url.pathname);
    if (req.method === 'GET' && cl) {
      const lines = await asUser(sess, (q) => svcIn(q).listRateLines(sess.account_id, cl[1]!));
      json(res, 200, { lines });
      return true;
    }
    if (req.method === 'POST' && cl) {
      const b = await body();
      const line = await asUser(sess, (q) => svcIn(q).addRateLine({
        accountId: sess.account_id, rateCardId: cl[1]!, chargeCode: String(b.charge_code), rateBasis: b.rate_basis,
        ...opt('originLocationId', b.origin_location_id), ...opt('destinationLocationId', b.destination_location_id),
        ...(b.rate_paise !== undefined ? { ratePaise: Number(b.rate_paise) } : {}),
        ...(b.percent_bp !== undefined ? { percentBp: Number(b.percent_bp) } : {}),
        ...(b.percent_of_charge_code ? { percentOfChargeCode: String(b.percent_of_charge_code) } : {}),
        ...(b.minimum_charge_paise !== undefined ? { minimumChargePaise: Number(b.minimum_charge_paise) } : {}),
        ...(b.effective_from ? { effectiveFrom: String(b.effective_from) } : {}),
        ...(b.effective_to ? { effectiveTo: String(b.effective_to) } : {}),
        ...(b.notes ? { notes: String(b.notes) } : {}),
        ...(Array.isArray(b.brackets) ? {
          brackets: b.brackets.map((x: any) => ({
            ...(x.name ? { name: String(x.name) } : {}),
            weightFromKg: Number(x.weight_from_kg),
            ...(x.weight_to_kg === null || x.weight_to_kg === undefined ? {} : { weightToKg: Number(x.weight_to_kg) }),
            ratePaise: Number(x.rate_paise),
            ...(x.minimum_charge_paise === null || x.minimum_charge_paise === undefined ? {} : { minimumChargePaise: Number(x.minimum_charge_paise) }),
          })),
        } : {}),
      }));
      rec(`COM      RATE-LINE ${line.charge_code} ${line.rate_basis} on card ${cl[1]!.slice(0, 8)}`);
      json(res, 201, { line });
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/com/rate-cards') {
      const b = await body();
      const card = await asUser(sess, (q) => svcIn(q).createRateCard({
        accountId: sess.account_id, customerId: String(b.customer_id), cardCode: String(b.card_code),
        cardName: String(b.card_name), mode: b.mode,
        ...(b.effective_from ? { effectiveFrom: String(b.effective_from) } : {}),
        ...(b.effective_to ? { effectiveTo: String(b.effective_to) } : {}),
        ...(b.notes ? { notes: String(b.notes) } : {}),
      }));
      rec(`COM      RATE-CARD ${card.card_code} ${card.mode}`);
      json(res, 201, { rate_card: card });
      return true;
    }

    /* ───────────────── buy side · the partner network (INTERNAL) ───────────────── */

    if (req.method === 'GET' && url.pathname === '/com/vendors') {
      const vendors = await asUser(sess, (q) => svcIn(q).listVendors(sess.account_id, {
        ...(url.searchParams.get('category') ? { category: url.searchParams.get('category')! } : {}),
        activeOnly: url.searchParams.get('active') === '1',
      }));
      json(res, 200, { vendors });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/com/vendors') {
      const b = await body();
      const vendor = await asUser(sess, (q) => svcIn(q).createVendor({
        accountId: sess.account_id, vendorCode: String(b.vendor_code), vendorName: String(b.vendor_name), category: b.category,
        ...opt('carrierId', b.carrier_id), ...opt('contactEmail', b.contact_email), ...opt('gstin', b.gstin),
      }));
      rec(`COM      VENDOR   ${vendor.vendor_code} ${vendor.category}`);
      json(res, 201, { vendor });
      return true;
    }
    if (req.method === 'GET' && url.pathname === '/com/vendor-rates') {
      const rates = await asUser(sess, (q) => svcIn(q).listVendorRates(sess.account_id, {
        ...(url.searchParams.get('vendor') ? { vendorId: url.searchParams.get('vendor')! } : {}),
        ...(url.searchParams.get('cost_code') ? { costCode: url.searchParams.get('cost_code')! } : {}),
      }));
      json(res, 200, { vendor_rates: rates });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/com/vendor-rates') {
      const b = await body();
      const rate = await asUser(sess, (q) => svcIn(q).addVendorRate({
        accountId: sess.account_id, vendorId: String(b.vendor_id), costCode: b.cost_code, rateBasis: b.rate_basis,
        ...opt('mode', b.mode), ...opt('originLocationId', b.origin_location_id), ...opt('destinationLocationId', b.destination_location_id),
        ...(b.rate_paise !== undefined ? { ratePaise: Number(b.rate_paise) } : {}),
        ...(b.percent_bp !== undefined ? { percentBp: Number(b.percent_bp) } : {}),
        ...opt('percentOfCostCode', b.percent_of_cost_code),
        ...(b.minimum_charge_paise !== undefined ? { minimumChargePaise: Number(b.minimum_charge_paise) } : {}),
        ...(b.effective_from ? { effectiveFrom: String(b.effective_from) } : {}),
        ...(b.effective_to ? { effectiveTo: String(b.effective_to) } : {}),
        ...(b.contract_reference ? { contractReference: String(b.contract_reference) } : {}),
        ...(Array.isArray(b.brackets) ? {
          brackets: b.brackets.map((x: any) => ({
            ...(x.name ? { name: String(x.name) } : {}),
            weightFromKg: Number(x.weight_from_kg),
            ...(x.weight_to_kg === null || x.weight_to_kg === undefined ? {} : { weightToKg: Number(x.weight_to_kg) }),
            ratePaise: Number(x.rate_paise),
            ...(x.minimum_charge_paise === null || x.minimum_charge_paise === undefined ? {} : { minimumChargePaise: Number(x.minimum_charge_paise) }),
          })),
        } : {}),
      }));
      rec(`COM      BUY-RATE ${rate.cost_code} ${rate.rate_basis}`);
      json(res, 201, { vendor_rate: rate });
      return true;
    }

    /* ───────────────── resolve and apply ───────────────── */

    if (req.method === 'POST' && url.pathname === '/com/resolve-preview') {
      const b = await body();
      const out = await asUser(sess, async (q) => {
        const svc = svcIn(q);
        // Called with an LR, the shipment's own facts win: the operator previews what the LR
        // would be priced at, not what someone typed into a form.
        if (b.lr_id) {
          const lr = await svc.loadLr(sess.account_id, String(b.lr_id));
          if (!lr.billing_customer_id) throw new NoBillingCustomerError(lr.lr_number);
          const weight = await svc.resolveWeight(sess.account_id, lr);
          return {
            lr_number: lr.lr_number, weight_basis: weight.basis, volumetric_divisor: weight.divisor,
            ...(await svc.resolvePreview({
              accountId: sess.account_id, customerId: lr.billing_customer_id, mode: lr.mode,
              originLocationId: lr.origin_location_id, destinationLocationId: lr.destination_location_id,
              chargeableWeightKg: weight.weightKg,
              ...(b.on_date ? { onDate: String(b.on_date) } : (lr.lr_date ? { onDate: String(lr.lr_date) } : {})),
            })),
          };
        }
        return svc.resolvePreview({
          accountId: sess.account_id, customerId: String(b.customer_id), mode: String(b.mode),
          ...opt('originLocationId', b.origin_location_id), ...opt('destinationLocationId', b.destination_location_id),
          chargeableWeightKg: Number(b.chargeable_weight_kg),
          ...(b.on_date ? { onDate: String(b.on_date) } : {}),
        });
      });
      rec(`COM      PREVIEW  ${(out as any).lr_number ?? 'ad-hoc'} -> ${out.lines.length} line(s) ${out.total_paise}p`);
      json(res, 200, out);
      return true;
    }

    const as = APPLY_SELL.exec(url.pathname);
    if (req.method === 'POST' && as) {
      const b = await body();
      const out = await asUser(sess, (q) => svcIn(q).applyRateCard({
        accountId: sess.account_id, lrId: as[1]!, replace: b.replace === true,
        ...(b.on_date ? { onDate: String(b.on_date) } : {}),
      }));
      rec(`COM      RATE     ${out.lrNumber} card=${out.rateCardCode ?? '-'} applied=${out.applied} replaced=${out.replaced}${out.skipped ? ` skipped=${out.skipped}` : ''}`);
      json(res, 200, { rating: out });
      return true;
    }

    // docs/01 §9 step 6 · "any line may be overridden by a user; the override must be logged".
    // The service has enforced that since wave 6, and migration 016's CHECK enforces it in the
    // database - but nothing could reach either, because overrideChargeLine had no caller.
    // AT-DECA-004's "an override records a reason" was true of the service and false of the
    // product. Same orphaned-service shape TRZ-OPS10 found in dom017's cancel branch.
    const ov = OVERRIDE_LINE.exec(url.pathname);
    if (req.method === 'POST' && ov) {
      const b = await body();
      const out = await asUser(sess, (q) => svcIn(q).overrideChargeLine({
        accountId: sess.account_id,
        chargeLineId: ov[2]!,
        overrideReason: String(b.override_reason ?? ''),
        ...(b.quantity !== undefined ? { quantity: Number(b.quantity) } : {}),
        ...(b.rate_paise !== undefined ? { ratePaise: Number(b.rate_paise) } : {}),
        ...(b.amount_paise !== undefined ? { amountPaise: Number(b.amount_paise) } : {}),
        ...(b.description !== undefined ? { description: String(b.description) } : {}),
      }));
      rec(`COM      OVERRIDE line=${ov[2]!.slice(0, 8)} amount=${out.amount_paise}`);
      json(res, 200, { charge_line: out });
      return true;
    }

    const ab = APPLY_BUY.exec(url.pathname);
    if (req.method === 'POST' && ab) {
      const b = await body();
      const assignments = (Array.isArray(b.assignments) ? b.assignments : [])
        .map((x: any) => ({ costCode: String(x.cost_code), vendorId: String(x.vendor_id) }));
      const out = await asUser(sess, (q) => svcIn(q).applyVendorRates({
        accountId: sess.account_id, lrId: ab[1]!, assignments, replace: b.replace === true,
        ...(b.on_date ? { onDate: String(b.on_date) } : {}),
      }));
      rec(`COM      COST     ${out.lrNumber} applied=${out.applied} skipped=${out.skipped.length}`);
      json(res, 200, { costing: out });
      return true;
    }

    // AT-FIN-024 · manual charge and cost line entry, over chargeLineService.addChargeLine /
    // addCostLine. The SAC stamp, the override-reason CHECK and the late-cost GP_RESTATED path are
    // all enforced in the service (chargeLineService.ts); this handler only maps the wire shape.
    const cgl = CHARGE_LINES.exec(url.pathname);
    if (req.method === 'POST' && cgl) {
      const b = await body();
      const line = await asUser(sess, (q) => chargeIn(q).addChargeLine({
        accountId: sess.account_id, lrId: cgl[1]!, chargeCode: String(b.charge_code),
        ...opt('description', b.description),
        ...(b.quantity !== undefined ? { quantity: Number(b.quantity) } : {}),
        ...opt('unit', b.unit),
        ratePaise: Number(b.rate_paise),
        ...(b.amount_paise !== undefined ? { amountPaise: Number(b.amount_paise) } : {}),
        ...opt('overrideReason', b.override_reason),
        ...(b.is_auto_rated !== undefined ? { isAutoRated: !!b.is_auto_rated } : {}),
        ...opt('rateSource', b.rate_source),
      }));
      rec(`COM      CHARGE-LINE ${line.charge_code} ${line.amount_paise}p on lr=${cgl[1]!.slice(0, 8)}`);
      json(res, 201, { line });
      return true;
    }

    const csl = COST_LINES.exec(url.pathname);
    if (req.method === 'POST' && csl) {
      const b = await body();
      const line = await asUser(sess, (q) => chargeIn(q).addCostLine({
        accountId: sess.account_id, lrId: csl[1]!, costCode: b.cost_code, description: String(b.description),
        ...(b.quantity !== undefined ? { quantity: Number(b.quantity) } : {}),
        ...opt('unit', b.unit),
        ratePaise: Number(b.rate_paise),
        ...(b.amount_paise !== undefined ? { amountPaise: Number(b.amount_paise) } : {}),
        ...opt('carrierId', b.carrier_id),
        ...opt('vendorName', b.vendor_name),
        ...opt('vendorReference', b.vendor_reference),
        ...opt('incurredOn', b.incurred_on),
      }));
      rec(`COM      COST-LINE ${line.cost_code} ${line.amount_paise}p is_late=${line.is_late} on lr=${csl[1]!.slice(0, 8)}`);
      json(res, 201, { line });
      return true;
    }

    // TRZ-MONEY · AT-FIN-023 + AT-DECA-004. The handler no longer assembles the payload itself.
    // It used to select both tables and hand whatever RLS returned to grossProfit(), which is how
    // a seat that cannot see cost was answered `cost_lines: [], gross_profit: {cost_paise: 0}` -
    // a 200 carrying a fabricated margin rather than a refusal. rateCardService.ratingFor() asks
    // the visibility question first and OMITS the keys it may not answer.
    const rt = RATING.exec(url.pathname);
    if (req.method === 'GET' && rt) {
      const out = await asUser(sess, (q) => svcIn(q).ratingFor(sess.account_id, rt[1]!));
      rec(`COM      RATING   ${out.lr_number} sell=${out.sell_visible} cost=${out.cost_visible}`
        + `${out.cost_visible ? ` gp=${out.gross_profit?.gross_profit_paise}p` : ' (cost withheld from this seat)'}`);
      json(res, 200, out);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`COM      ${req.method} ${url.pathname} -> ${code} ${e.name}: ${String(e.message).slice(0, 120)}`);
    json(res, code, {
      error: e.name, message: e.message,
      ...(e.issues ? { issues: e.issues } : {}),
      ...(e.candidates ? { candidates: e.candidates } : {}),
    });
    return true;
  }
};
