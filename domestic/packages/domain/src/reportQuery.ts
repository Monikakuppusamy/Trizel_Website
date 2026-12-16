/**
 * RPT-02 / AT-WEBQ-010 — the shared filter model for all thirteen reports, and the route-level
 * half of the touching-guard.
 *
 * ONE builder, thirteen reports. The proposal names thirteen reports and the client scope §19 gives
 * each of them a filter list; those lists overlap almost completely (date range, customer, mode,
 * status, route, plus three report-specific ones). Writing thirteen handlers would mean thirteen
 * places for "customer" to mean something slightly different. So the catalogue row
 * (`public.rpt_report_catalogue`, migration 042) declares which filters a report supports, and this
 * module turns a request into SQL for whichever report was asked for.
 *
 * A FILTER THE REPORT DOES NOT SUPPORT IS AN ERROR, NOT A NO-OP. Silently ignoring `?vendor=` on the
 * DSR would hand an operator a full result set that looks filtered. That is the docs/03 §8 failure
 * mode in miniature — a wrong answer with no error — so `buildReportQuery` throws
 * UnsupportedFilterError naming the filter and what the report does support.
 *
 * THE GUARD (layer 3 of three; the other two are in migration 043). Every SQL string this module
 * produces is passed through `assertProjectionOnly` before it reaches the database. It reads the
 * FROM and JOIN targets and refuses anything that is not a `rpt_` relation. The database-side
 * guards are stronger — they walk pg_depend transitively and cannot be fooled by an alias — but
 * this one fails at the point the SQL is written, which is where the mistake is made.
 */

export interface ReportDefinition {
  readonly report_key: string;
  readonly title: string;
  readonly category: 'operational' | 'financial' | 'management';
  readonly sort_order: number;
  readonly view_name: string;
  readonly grain: string;
  readonly summary: string;
  readonly source_note: string;
  readonly filters: readonly string[];
  readonly group_by_keys: readonly string[];
  readonly measure_columns: readonly string[];
  /** The subset of measure_columns that may be added up. An age, a percentage and a per-group
   *  distinct count are all measures and none of them survives a sum (migration 040). */
  readonly total_columns: readonly string[];
  readonly mono_columns: readonly string[];
  readonly default_order: string;
}

/** Everything a caller may ask for. Absent means "not filtered", never "filtered to nothing". */
export interface ReportFilterInput {
  readonly from?: string | null;        // inclusive, on the report's own report_date (IST calendar day)
  readonly to?: string | null;          // inclusive
  readonly customer?: string | null;    // customer_code, customer id, or a fragment of the name
  readonly mode?: string | null;
  readonly status?: string | null;
  readonly route?: string | null;       // 'MAA-BLR', or a bare 'MAA' to match either end
  readonly vendor?: string | null;      // vendor_code, vendor id, or a fragment of the name
  readonly ageing?: string | null;      // 0-30 | 31-60 | 61-90 | 90+ | not-issued
  readonly po?: string | null;
  readonly groupBy?: string | null;
  readonly limit?: number | null;
}

export interface BuiltReportQuery {
  readonly sql: string;
  readonly params: readonly unknown[];
  readonly applied: Readonly<Record<string, unknown>>;
  readonly grouped: boolean;
}

export class UnsupportedFilterError extends Error {
  constructor(readonly reportKey: string, readonly filter: string, readonly supported: readonly string[]) {
    super(
      `The ${reportKey} report does not filter by ${filter}. It supports: ${supported.length ? supported.join(', ') : 'no filters'}.`,
    );
    this.name = 'UnsupportedFilterError';
  }
}

export class UnsupportedGroupingError extends Error {
  constructor(readonly reportKey: string, readonly groupBy: string, readonly supported: readonly string[]) {
    super(
      `The ${reportKey} report cannot be rolled up by ${groupBy}. It offers: ${supported.length ? supported.join(', ') : 'no roll-ups'}.`,
    );
    this.name = 'UnsupportedGroupingError';
  }
}

export class ProjectionOnlyViolation extends Error {
  constructor(readonly relations: readonly string[]) {
    super(
      `AT-WEBQ-010 · a report query may not read an operational table. It reads: ${relations.join(', ')}. ` +
      `Reports read public.rpt_* only (docs/06 §6.2; the incident is docs/03 §8).`,
    );
    this.name = 'ProjectionOnlyViolation';
  }
}

/**
 * AT-FIN-029 — the Gross Profit report's grain, restricted per desk. The report itself is one view
 * with one filter model (above); what changes by persona is not which rows come back — RLS already
 * settles that — but which SHAPE of the answer a desk is handed. Management gets the number for the
 * whole book, operations gets it per job, finance gets it per period. The roll-up dimensions the
 * report offers at the query layer (customer/mode/route/day/week/quarter/year/lr) are not handed to
 * a desk: those exist for the SQL to be exercised and reconciled in tests.
 *
 * `null` means "the ungrouped, per-row query" (no `group_by` supplied).
 *
 * A LIST PER DESK, NOT ONE GRAIN. It was one grain per desk when AT-FIN-029 was written, and
 * AT-FIN-026 (dom110) then shipped the `master` roll-up: gross profit by master shipment, which is
 * to say by flight. Its own acceptance test asks for it as OPERATIONS. With one grain per desk that
 * request is a 403 and the merged feature is unreachable from every desk, so the map holds a list.
 *
 * Why `master` is safe to add HERE and nowhere else: operations already holds `null`, the ungrouped
 * per-LR grain, which is the FINEST shape this report has. A flight roll-up aggregates exactly the
 * rows operations can already read one by one, so it discloses strictly less than the grain it
 * already has. The same is not true of finance (period) or management (aggregate): for them
 * `master` would be new, finer detail, so they keep their single grain.
 *
 * SUPERVISOR IS DELIBERATELY NOT WIDENED, and this is the one place the two desks differ. dom062
 * gives supervisor and operations identical command lists and the test below still asserts they
 * mirror each other on everything else, but only operations has a merged requirement for the flight
 * roll-up. Widening supervisor too would be granting an authorisation nobody asked for; it is a
 * one-line change here if that is ever decided.
 *
 * A persona absent from this map is not gated here at all, and any report_key with no
 * group_by_keys (i.e. not Gross Profit) is exempt.
 */
export const GP_GRAINS_BY_PERSONA: Record<string, readonly (string | null)[]> = {
  management: ['aggregate'],
  operations: [null, 'master'],
  supervisor: [null],
  finance: ['period'],
};

/** How a grain reads in a sentence. `null` is the ungrouped per-row query. */
const grainName = (g: string | null) => g ?? 'per-row';

export class GrainNotPermittedError extends Error {
  constructor(
    readonly reportKey: string,
    readonly persona: string,
    readonly requestedGrain: string | null,
    readonly allowedGrains: readonly (string | null)[],
  ) {
    super(
      `Your role (${persona}) may only view ${reportKey} at the ` +
      `${allowedGrains.map(grainName).join(' or ')} grain. ` +
      `Requested: ${grainName(requestedGrain)}.`,
    );
    this.name = 'GrainNotPermittedError';
  }
}

/**
 * Throws unless `persona` is allowed the requested grouping on `def`. A report with no
 * `group_by_keys` at all (every report but Gross Profit today) is not grain-gated — there is
 * nothing to restrict. A persona not named in `GP_GRAINS_BY_PERSONA` is likewise not gated here.
 */
export function assertGrainAllowed(def: ReportDefinition, persona: string, groupBy: string | null | undefined): void {
  if (def.group_by_keys.length === 0) return;
  const allowed = GP_GRAINS_BY_PERSONA[persona];
  if (!allowed) return;
  const requested = groupBy?.trim() || null;
  if (!allowed.includes(requested)) {
    throw new GrainNotPermittedError(def.report_key, persona, requested, allowed);
  }
}

/* ─────────────────────────── the guard, layer 3 ─────────────────────────── */

const FROM_OR_JOIN = /\b(?:from|join)\s+([a-zA-Z_][a-zA-Z0-9_.]*)/gi;

/** Every relation a statement names after FROM or JOIN. Aliases and schemas are stripped. */
export function relationsRead(sql: string): string[] {
  const out = new Set<string>();
  for (const m of sql.matchAll(FROM_OR_JOIN)) {
    const raw = (m[1] ?? '').toLowerCase();
    if (!raw || raw === 'lateral' || raw === '(') continue;
    out.add(raw.includes('.') ? raw.slice(raw.lastIndexOf('.') + 1) : raw);
  }
  return [...out];
}

/**
 * Throws unless every relation the statement reads is part of the reporting projection.
 * The allow-list is the same one migration 043 states in SQL: public.rpt_*.
 */
export function assertProjectionOnly(sql: string): void {
  if (sql.includes(';')) throw new ProjectionOnlyViolation(['<a report query is one statement>']);
  const bad = relationsRead(sql).filter((r) => !r.startsWith('rpt_'));
  if (bad.length) throw new ProjectionOnlyViolation(bad.sort());
}

/* ─────────────────────────── the builder ─────────────────────────── */

const VIEW_NAME = /^rpt_[a-z0-9_]+$/;
export const DEFAULT_LIMIT = 500;
export const MAX_LIMIT = 5000;

/** The roll-up dimensions the Gross Profit report offers (client scope §19.3, "any dimension"). */
const GROUP_DIMENSIONS: Record<string, readonly string[]> = {
  customer: ['customer_id', 'customer_code', 'customer_name'],
  mode: ['mode'],
  route: ['route'],
  period: ['period_month'],
  day: ['period_day'],
  week: ['period_week'],
  quarter: ['period_quarter'],
  year: ['period_year'],
  status: ['status'],
  lr: ['lr_number', 'lr_date', 'customer_code', 'customer_name', 'mode', 'route'],
  master: ['master_shipment_id', 'mawb_number'],
  /** The whole-book roll-up: one row, no dimension columns (AT-FIN-029). */
  aggregate: [],
};

/** The measures a roll-up sums. Only the Gross Profit report groups today, so this is its set. */
const GROUP_MEASURES = `
  count(*)::int                                  as shipment_count,
  coalesce(sum(revenue_paise), 0)                as revenue_paise,
  coalesce(sum(disbursement_paise), 0)           as disbursement_paise,
  coalesce(sum(cost_paise), 0)                   as cost_paise,
  coalesce(sum(gross_profit_paise), 0)           as gross_profit_paise,
  case when coalesce(sum(revenue_paise), 0) = 0 then null
       else round((sum(gross_profit_paise)::numeric * 100) / sum(revenue_paise), 4) end as gross_profit_pct,
  coalesce(sum(chargeable_weight), 0)            as chargeable_weight`;

export function buildReportQuery(def: ReportDefinition, input: ReportFilterInput): BuiltReportQuery {
  if (!VIEW_NAME.test(def.view_name)) {
    throw new ProjectionOnlyViolation([def.view_name]);
  }
  const supports = (f: string) => def.filters.includes(f);
  const params: unknown[] = [];
  const where: string[] = [];
  const applied: Record<string, unknown> = {};
  const p = (v: unknown) => { params.push(v); return `$${params.length}`; };

  const need = (key: string, filterName: string, value: unknown) => {
    if (value === undefined || value === null || value === '') return false;
    if (!supports(filterName)) throw new UnsupportedFilterError(def.report_key, key, def.filters);
    applied[key] = value;
    return true;
  };

  if (need('from', 'date_range', input.from)) where.push(`report_date >= ${p(input.from)}::date`);
  if (need('to', 'date_range', input.to)) where.push(`report_date <= ${p(input.to)}::date`);

  if (need('customer', 'customer', input.customer)) {
    const v = p(input.customer);
    // one filter, three ways an operator naturally identifies a customer
    where.push(`(customer_code = ${v} or customer_id::text = ${v} or customer_name ilike '%' || ${v} || '%')`);
  }
  if (need('mode', 'mode', input.mode)) where.push(`mode = ${p(input.mode)}`);
  if (need('status', 'status', input.status)) where.push(`status = ${p(input.status)}`);
  if (need('route', 'route', input.route)) {
    const v = p(input.route);
    // 'MAA-BLR' matches the lane; a bare 'MAA' matches either end of it
    where.push(`(route = ${v} or origin_code = ${v} or destination_code = ${v})`);
  }
  if (need('vendor', 'vendor', input.vendor)) {
    const v = p(input.vendor);
    where.push(`(vendor_code = ${v} or vendor_id::text = ${v} or vendor_name ilike '%' || ${v} || '%')`);
  }
  if (need('ageing', 'ageing_bucket', input.ageing)) where.push(`ageing_bucket = ${p(input.ageing)}`);
  if (need('po', 'po', input.po)) where.push(`po_number = ${p(input.po)}`);

  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? DEFAULT_LIMIT)), MAX_LIMIT);
  const whereSql = where.length ? `\n where ${where.join('\n   and ')}` : '';

  let sql: string;
  let grouped = false;
  const groupBy = input.groupBy?.trim() || null;
  if (groupBy) {
    if (!def.group_by_keys.includes(groupBy)) {
      throw new UnsupportedGroupingError(def.report_key, groupBy, def.group_by_keys);
    }
    const dims = GROUP_DIMENSIONS[groupBy];
    if (!dims) throw new UnsupportedGroupingError(def.report_key, groupBy, def.group_by_keys);
    grouped = true;
    applied['group_by'] = groupBy;
    if (dims.length === 0) {
      // aggregate: the whole book as one row — no GROUP BY, no dimension columns, no row order to break ties on
      sql =
        `select${GROUP_MEASURES}\n` +
        `  from public.${def.view_name}${whereSql}\n` +
        ` limit ${limit}`;
    } else {
      sql =
        `select ${dims.join(', ')},${GROUP_MEASURES}\n` +
        `  from public.${def.view_name}${whereSql}\n` +
        ` group by ${dims.join(', ')}\n` +
        ` order by gross_profit_paise desc, ${dims[0]}\n` +
        ` limit ${limit}`;
    }
  } else {
    sql =
      `select *\n  from public.${def.view_name}${whereSql}\n` +
      ` order by ${def.default_order}\n limit ${limit}`;
  }

  assertProjectionOnly(sql);
  return { sql, params, applied, grouped };
}

/**
 * The totals row an operator expects under a money report. Computed from the rows already returned,
 * never by running the query a second time: two round trips can disagree, and a footer that
 * disagrees with the column above it is worse than no footer.
 */
export function summariseRows(
  rows: readonly Record<string, unknown>[],
  totalColumns: readonly string[],
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const col of totalColumns) {
    // belt and braces over the catalogue: a ratio can never be summed, whatever a future edit says
    if (col.endsWith('_pct') || col.startsWith('revenue_per_')) continue;
    let sum = 0;
    let sawNumber = false;
    for (const row of rows) {
      const v = row[col];
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
      if (Number.isFinite(n)) { sum += n; sawNumber = true; }
    }
    if (sawNumber) totals[col] = sum;
  }
  return totals;
}
