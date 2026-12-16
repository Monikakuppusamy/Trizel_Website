/**
 * RPT-02 · the shared filter model and the route-level touching-guard, as pure functions.
 *
 * No database. These are the rules the API applies before it talks to Postgres, so they are the
 * cheapest place to prove that an unsupported filter is refused rather than ignored, and that a
 * query naming an operational table never leaves the process.
 */
import { describe, it, expect } from 'vitest';
import {
  buildReportQuery, summariseRows, relationsRead, assertProjectionOnly,
  UnsupportedFilterError, UnsupportedGroupingError, ProjectionOnlyViolation,
  assertGrainAllowed, GrainNotPermittedError,
  DEFAULT_LIMIT, MAX_LIMIT, type ReportDefinition,
} from '../src/reportQuery';

const dsr: ReportDefinition = {
  report_key: 'dsr', title: 'Daily Status Report', category: 'operational', sort_order: 2,
  view_name: 'rpt_dsr_report', grain: 'one row per LR', summary: '', source_note: '',
  filters: ['date_range', 'customer', 'mode', 'status', 'route'],
  group_by_keys: [],
  measure_columns: ['pieces', 'chargeable_weight'],
  total_columns: ['pieces', 'chargeable_weight'],
  mono_columns: ['lr_number'],
  default_order: 'report_date desc, lr_number',
};

const gp: ReportDefinition = {
  ...dsr,
  report_key: 'gross_profit', title: 'Gross Profit Report', category: 'management', sort_order: 10,
  view_name: 'rpt_gross_profit_report',
  group_by_keys: ['customer', 'mode', 'route', 'period', 'day', 'week', 'quarter', 'year', 'lr', 'master', 'aggregate'],
  measure_columns: ['revenue_paise', 'cost_paise', 'gross_profit_paise', 'gross_profit_pct'],
  total_columns: ['revenue_paise', 'cost_paise', 'gross_profit_paise'],
  default_order: 'report_date desc, lr_number',
};

const outstanding: ReportDefinition = {
  ...dsr,
  report_key: 'outstanding', title: 'Outstanding Report', category: 'financial', sort_order: 6,
  view_name: 'rpt_outstanding_report',
  filters: ['date_range', 'customer', 'ageing_bucket'],
  measure_columns: ['amount_paise', 'age_days'],
  total_columns: ['amount_paise'],          // an age is a measure; adding ages up is nonsense
  default_order: 'age_days desc nulls last',
};

describe('the shared filter model', () => {
  it('applies only the filters it was given, and parameterises every one of them', () => {
    const q = buildReportQuery(dsr, { from: '2026-08-01', to: '2026-08-31', customer: 'DEMO-C1', mode: 'air_d2d' });
    expect(q.params).toEqual(['2026-08-01', '2026-08-31', 'DEMO-C1', 'air_d2d']);
    expect(q.sql).toContain('report_date >= $1::date');
    expect(q.sql).toContain('report_date <= $2::date');
    expect(q.sql).not.toContain('DEMO-C1');            // the value is bound, never interpolated
    expect(q.applied).toEqual({ from: '2026-08-01', to: '2026-08-31', customer: 'DEMO-C1', mode: 'air_d2d' });
  });

  it('matches a customer by code, id or a fragment of the name, from one filter', () => {
    const q = buildReportQuery(dsr, { customer: 'Southern' });
    expect(q.sql).toContain('customer_code = $1');
    expect(q.sql).toContain('customer_id::text = $1');
    expect(q.sql).toContain("customer_name ilike '%' || $1 || '%'");
  });

  it('matches a route by lane, or by either end of it', () => {
    const q = buildReportQuery(dsr, { route: 'MAA' });
    expect(q.sql).toContain('route = $1');
    expect(q.sql).toContain('origin_code = $1');
    expect(q.sql).toContain('destination_code = $1');
  });

  it('REFUSES a filter the report does not support instead of ignoring it', () => {
    // silently ignoring ?vendor= would hand the operator a full result set that looks filtered
    expect(() => buildReportQuery(dsr, { vendor: 'CCM' })).toThrow(UnsupportedFilterError);
    try {
      buildReportQuery(dsr, { vendor: 'CCM' });
    } catch (e) {
      expect((e as Error).message).toBe(
        'The dsr report does not filter by vendor. It supports: date_range, customer, mode, status, route.');
    }
  });

  it('refuses an ageing filter on a report that has no ageing column', () => {
    expect(() => buildReportQuery(dsr, { ageing: '0-30' })).toThrow(UnsupportedFilterError);
    expect(() => buildReportQuery(outstanding, { ageing: '0-30' })).not.toThrow();
  });

  it('treats an empty string as "not filtered", not as "filtered to nothing"', () => {
    // `status` is OMITTED rather than passed as undefined: under exactOptionalPropertyTypes an
    // optional `string | null` field refuses an explicit undefined, and the only real caller builds
    // filters from URLSearchParams.get(), which yields string | null and never undefined.
    const q = buildReportQuery(dsr, { customer: '', mode: null });
    expect(q.params).toEqual([]);
    expect(q.sql).not.toContain('where');
    expect(q.applied).toEqual({});
  });

  it('clamps the row limit at both ends', () => {
    expect(buildReportQuery(dsr, {}).sql).toContain(`limit ${DEFAULT_LIMIT}`);
    expect(buildReportQuery(dsr, { limit: 0 }).sql).toContain('limit 1');
    expect(buildReportQuery(dsr, { limit: 99_999 }).sql).toContain(`limit ${MAX_LIMIT}`);
  });

  it('rolls Gross Profit up by a dimension the catalogue offers, and refuses one it does not', () => {
    const q = buildReportQuery(gp, { groupBy: 'customer' });
    expect(q.grouped).toBe(true);
    expect(q.sql).toContain('group by customer_id, customer_code, customer_name');
    expect(q.sql).toContain('sum(revenue_paise)');
    // GP% on a roll-up is recomputed from the summed halves, never averaged from the rows
    expect(q.sql).toContain('sum(gross_profit_paise)::numeric * 100) / sum(revenue_paise)');
    expect(() => buildReportQuery(gp, { groupBy: 'consignee' })).toThrow(UnsupportedGroupingError);
    expect(() => buildReportQuery(dsr, { groupBy: 'customer' })).toThrow(UnsupportedGroupingError);
  });

  it('carries the filters into a roll-up, so a grouped report is filtered the same way', () => {
    const q = buildReportQuery(gp, { groupBy: 'route', customer: 'DEMO-C1', from: '2026-07-01' });
    expect(q.sql).toContain('group by route');
    expect(q.params).toEqual(['2026-07-01', 'DEMO-C1']);
  });

  it('rolls Gross Profit up by day, week, quarter and year, beyond the existing month roll-up', () => {
    const byDay = buildReportQuery(gp, { groupBy: 'day' });
    expect(byDay.grouped).toBe(true);
    expect(byDay.sql).toContain('group by period_day');
    expect(byDay.sql).toContain('sum(gross_profit_paise)::numeric * 100) / sum(revenue_paise)');

    const byWeek = buildReportQuery(gp, { groupBy: 'week' });
    expect(byWeek.sql).toContain('group by period_week');

    const byQuarter = buildReportQuery(gp, { groupBy: 'quarter' });
    expect(byQuarter.sql).toContain('group by period_quarter');

    const byYear = buildReportQuery(gp, { groupBy: 'year' });
    expect(byYear.sql).toContain('group by period_year');
  });

  it('rolls Gross Profit up by master shipment (flight), including LRs not yet assigned to one', () => {
    const q = buildReportQuery(gp, { groupBy: 'master' });
    expect(q.grouped).toBe(true);
    expect(q.sql).toContain('group by master_shipment_id, mawb_number');
    expect(q.sql).toContain('sum(revenue_paise)');
    // an LR with no master_shipment_id groups into its own NULL bucket rather than being dropped
    expect(q.sql).not.toContain('master_shipment_id is not null');
  });

  it('rolls Gross Profit up to one row for the whole book, with no GROUP BY and no dimension columns (AT-FIN-029)', () => {
    const q = buildReportQuery(gp, { groupBy: 'aggregate' });
    expect(q.grouped).toBe(true);
    expect(q.sql).not.toContain('group by');
    expect(q.sql).not.toContain('order by');
    expect(q.sql).toContain('sum(revenue_paise)');
    expect(q.sql).toContain('sum(gross_profit_paise)::numeric * 100) / sum(revenue_paise)');
    expect(q.applied).toEqual({ group_by: 'aggregate' });
  });

  it('carries filters into the aggregate roll-up the same as any other grain', () => {
    const q = buildReportQuery(gp, { groupBy: 'aggregate', customer: 'DEMO-C1' });
    expect(q.sql).toContain('where');
    expect(q.params).toEqual(['DEMO-C1']);
  });
});

describe('AT-FIN-029 · the Gross Profit grain permitted per desk', () => {
  it('management is allowed the aggregate grain, and nothing else', () => {
    expect(() => assertGrainAllowed(gp, 'management', 'aggregate')).not.toThrow();
    expect(() => assertGrainAllowed(gp, 'management', null)).toThrow(GrainNotPermittedError);
    expect(() => assertGrainAllowed(gp, 'management', 'period')).toThrow(GrainNotPermittedError);
    expect(() => assertGrainAllowed(gp, 'management', 'customer')).toThrow(GrainNotPermittedError);
  });

  it('operations is allowed the ungrouped per-job grain and the flight roll-up, and nothing else', () => {
    expect(() => assertGrainAllowed(gp, 'operations', null)).not.toThrow();
    // AT-FIN-026 (dom110) asks for this one as operations. A flight roll-up aggregates the very
    // rows the ungrouped grain above already returns one by one, so it discloses strictly less.
    expect(() => assertGrainAllowed(gp, 'operations', 'master')).not.toThrow();
    expect(() => assertGrainAllowed(gp, 'operations', 'aggregate')).toThrow(GrainNotPermittedError);
    expect(() => assertGrainAllowed(gp, 'operations', 'period')).toThrow(GrainNotPermittedError);
    expect(() => assertGrainAllowed(gp, 'operations', 'day')).toThrow(GrainNotPermittedError);
  });

  it('supervisor mirrors operations (dom062: identical command lists), except for the flight roll-up', () => {
    expect(() => assertGrainAllowed(gp, 'supervisor', null)).not.toThrow();
    expect(() => assertGrainAllowed(gp, 'supervisor', 'aggregate')).toThrow(GrainNotPermittedError);
    // The one place the two desks differ, asserted so it stays a decision and not a drift: only
    // operations has a merged requirement for the master grain, so only operations was widened.
    expect(() => assertGrainAllowed(gp, 'supervisor', 'master')).toThrow(GrainNotPermittedError);
  });

  it('finance is allowed the per-period grain, and nothing else', () => {
    expect(() => assertGrainAllowed(gp, 'finance', 'period')).not.toThrow();
    expect(() => assertGrainAllowed(gp, 'finance', null)).toThrow(GrainNotPermittedError);
    expect(() => assertGrainAllowed(gp, 'finance', 'aggregate')).toThrow(GrainNotPermittedError);
    expect(() => assertGrainAllowed(gp, 'finance', 'year')).toThrow(GrainNotPermittedError);
  });

  it('names the report, the persona, what was asked for and what is allowed, when it throws', () => {
    try {
      assertGrainAllowed(gp, 'finance', 'customer');
      throw new Error('expected assertGrainAllowed to throw');
    } catch (e) {
      expect(e).toBeInstanceOf(GrainNotPermittedError);
      const err = e as GrainNotPermittedError;
      expect(err.reportKey).toBe('gross_profit');
      expect(err.persona).toBe('finance');
      expect(err.requestedGrain).toBe('customer');
      expect(err.allowedGrains).toEqual(['period']);
      expect(err.message).toContain('may only view gross_profit at the period grain');
    }
  });

  it('names every grain a desk is allowed, not just the first, when more than one is', () => {
    try {
      assertGrainAllowed(gp, 'operations', 'period');
      throw new Error('expected assertGrainAllowed to throw');
    } catch (e) {
      const err = e as GrainNotPermittedError;
      expect(err.allowedGrains).toEqual([null, 'master']);
      expect(err.message).toContain('at the per-row or master grain');
    }
  });

  it('treats an empty string the same as omitted', () => {
    expect(() => assertGrainAllowed(gp, 'operations', '')).not.toThrow();
    expect(() => assertGrainAllowed(gp, 'management', '')).toThrow(GrainNotPermittedError);
  });

  it('does not gate a report with no group_by_keys at all — there is no grain to restrict', () => {
    expect(() => assertGrainAllowed(dsr, 'operations', 'anything')).not.toThrow();
    expect(() => assertGrainAllowed(dsr, 'management', null)).not.toThrow();
  });

  it('does not gate a persona this map does not name', () => {
    expect(() => assertGrainAllowed(gp, 'driver', 'customer')).not.toThrow();
  });
});

describe('the touching-guard, layer 3 (in the process, before the SQL is sent)', () => {
  it('lists the relations a statement reads', () => {
    expect(relationsRead('select * from public.rpt_dsr_report r join public.rpt_po_facts p on true').sort())
      .toEqual(['rpt_dsr_report', 'rpt_po_facts']);
  });

  it('passes a query that reads only the projection', () => {
    expect(() => assertProjectionOnly('select * from public.rpt_booking_report where mode = $1')).not.toThrow();
  });

  it('refuses a query that reads an operational table, and names it', () => {
    expect(() => assertProjectionOnly('select lr_number from public.house_records')).toThrow(ProjectionOnlyViolation);
    try {
      assertProjectionOnly('select r.* from public.rpt_dsr_report r join public.house_records hr on hr.id = r.id');
    } catch (e) {
      expect((e as Error).message).toContain('house_records');
      expect((e as Error).message).toContain('docs/03 §8');
    }
  });

  it('refuses SVC’s live dsr_rows view, which is an operational read however convenient it looks', () => {
    expect(() => assertProjectionOnly('select * from public.dsr_rows')).toThrow(ProjectionOnlyViolation);
  });

  it('refuses more than one statement', () => {
    expect(() => assertProjectionOnly('select 1; select 2')).toThrow(ProjectionOnlyViolation);
  });

  it('cannot be reached with a view name the catalogue did not supply', () => {
    const forged = { ...dsr, view_name: 'house_records' } as ReportDefinition;
    expect(() => buildReportQuery(forged, {})).toThrow(ProjectionOnlyViolation);
  });
});

describe('the footer', () => {
  const rows = [
    { amount_paise: 1000, age_days: 40, gross_profit_pct: 12.5 },
    { amount_paise: 2500, age_days: 95, gross_profit_pct: 30.0 },
  ];

  it('adds up only the columns the catalogue says are additive', () => {
    // age_days is a measure and is NOT in total_columns: 40 + 95 = 135 is not a number about anything
    expect(summariseRows(rows, outstanding.total_columns)).toEqual({ amount_paise: 3500 });
  });

  it('never sums a percentage, whatever a future catalogue edit claims', () => {
    expect(summariseRows(rows, ['gross_profit_pct', 'amount_paise'])).toEqual({ amount_paise: 3500 });
  });

  it('reads numeric strings, which is how pg returns bigint', () => {
    expect(summariseRows([{ amount_paise: '700' }, { amount_paise: '300' }], ['amount_paise']))
      .toEqual({ amount_paise: 1000 });
  });

  it('omits a column with nothing numeric in it rather than reporting a confident zero', () => {
    expect(summariseRows([{ amount_paise: null }], ['amount_paise'])).toEqual({});
  });
});
