/**
 * TRZ-RPT lane routes · the thirteen reports (RPT-01/02/03, AT-CRIT-009, AT-WEBQ-010).
 *
 *   GET  /rpt/reports                     the catalogue: the 13, their filters, and how fresh the projection is
 *   GET  /rpt/reports/:key?<filters>      run one report · from, to, customer, mode, status, route,
 *                                         vendor, ageing, po, group_by, limit
 *   GET  /rpt/guard                       the touching-guard verdict (empty = every report reads the projection)
 *   POST /rpt/projection/refresh          rebuild this tenant's projection from the operational tables
 *   POST /rpt/projection/consume          incremental: consume domain_events from the cursor
 *
 * Every read goes through asUser(sess, …) so RLS applies exactly as it does for the mobile app, and
 * every report view is security_invoker, so a second tenant sees zero rows in all thirteen rather
 * than someone else's shipments. migrations/tests/rpt_reports.test.sql asserts that per report.
 *
 * THE GUARD RUNS ON EVERY REQUEST, not only in tests. `buildReportQuery` calls `assertProjectionOnly`
 * before the SQL leaves the process (migration 043, layer 3). A request that would read an
 * operational table is answered 500 with the offending relation named, which is louder than the
 * silent empty result set the docs/03 §8 incident produced.
 *
 * WHO MAY READ A REPORT. The desk roles (operations, supervisor, finance, management) and nobody
 * else — a driver's handset has no business pulling gross profit, and a CUSTOMER principal must
 * never reach this surface at all (the customer's world is the portal projection, migration 034).
 * Which of the desk roles sees which report is AT-PLT-014 and is D-GIT-gated; this is the coarse
 * line that can be drawn honestly today, and the refusal says who decided it.
 */
import type { LaneMount } from '../server';
import {
  buildReportQuery, summariseRows, UnsupportedFilterError, UnsupportedGroupingError,
  ProjectionOnlyViolation, assertGrainAllowed, GrainNotPermittedError, type ReportDefinition,
} from '../../domain/src/reportQuery';

/** The shape of a catalogue key. Built with `new RegExp` on purpose: the confidentiality registry in
 *  packages/domain/tests/buySideConfidentiality.test.ts enumerates endpoints by scanning for that
 *  form, and a dynamic route written as a literal regex would slip past the classifier unclassified. */
const REPORT_KEY = '[a-z0-9_]+';

export const REPORT_PERSONAS = new Set(['operations', 'supervisor', 'finance', 'management']);
export const PROJECTION_PERSONAS = new Set(['operations', 'supervisor', 'finance']);

const CATALOGUE_COLUMNS = `report_key, title, category, sort_order, view_name, grain, summary,
         source_note, filters, group_by_keys, measure_columns, total_columns, mono_columns,
         default_order`;
const CATALOGUE_SQL = `select ${CATALOGUE_COLUMNS} from public.rpt_report_catalogue order by sort_order`;
const ONE_REPORT_SQL = `select ${CATALOGUE_COLUMNS} from public.rpt_report_catalogue where report_key = $1`;

const forbidden = (persona: string, what: string) => ({
  error: 'forbidden',
  message: `Your role (${persona}) cannot ${what}. This was decided by the server, not the app.`,
});

export const mountRpt: LaneMount = async ({ req, res, url, sess, asUser, json, rec }) => {
  if (!url.pathname.startsWith('/rpt/')) return false;

  /* ── the catalogue, and how fresh the numbers are ────────────────────────── */
  if (req.method === 'GET' && url.pathname === '/rpt/reports') {
    if (!REPORT_PERSONAS.has(sess.persona)) {
      rec(`REJECT   /rpt/reports persona=${sess.persona}`);
      json(res, 403, forbidden(sess.persona, 'read reports'));
      return true;
    }
    const out = await asUser(sess, async (q) => {
      const reports = (await q(CATALOGUE_SQL)).rows;
      const state = (await q(
        `select last_event_id, last_full_refresh_at, last_incremental_at,
                shipment_rows, invoice_rows, invoice_lr_rows, cost_rows, po_rows, last_error
         from public.rpt_projection_state`)).rows[0] ?? null;
      // how far the projection is behind the event spine, stated rather than hidden
      const lag = (await q(
        `select count(*)::int as behind from public.domain_events
          where id > coalesce((select last_event_id from public.rpt_projection_state), 0)`)).rows[0];
      const violations = (await q(`select * from public.rpt_report_guard_violations()`)).rows;
      return { reports, projection: state, events_behind: lag?.behind ?? null, guard_violations: violations };
    });
    rec(`RPT-IDX  ${sess.persona} -> ${out.reports.length} report(s), ${out.events_behind} event(s) behind`);
    json(res, 200, out);
    return true;
  }

  /* ── the touching-guard verdict on its own, for a health check ───────────── */
  if (req.method === 'GET' && url.pathname === '/rpt/guard') {
    const rows = await asUser(sess, async (q) => (await q(`select * from public.rpt_report_guard_violations()`)).rows);
    rec(`RPT-GUARD ${sess.persona} -> ${rows.length} violation(s)`);
    json(res, 200, { ok: rows.length === 0, violations: rows });
    return true;
  }

  /* ── rebuild / catch up ──────────────────────────────────────────────────── */
  if (req.method === 'POST' && (url.pathname === '/rpt/projection/refresh' || url.pathname === '/rpt/projection/consume')) {
    if (!PROJECTION_PERSONAS.has(sess.persona)) {
      rec(`REJECT   ${url.pathname} persona=${sess.persona}`);
      json(res, 403, forbidden(sess.persona, 'rebuild the reporting projection'));
      return true;
    }
    const full = url.pathname.endsWith('refresh');
    const summary = await asUser(sess, async (q) => (await q(
      full
        ? `select public.rpt_refresh_reporting_projection($1::uuid) as r`
        : `select public.rpt_consume_events($1::uuid, 5000) as r`,
      [sess.account_id])).rows[0].r);
    rec(`RPT-PROJ ${sess.persona} ${full ? 'full' : 'incremental'} -> ${JSON.stringify(summary)}`);
    json(res, 200, summary);
    return true;
  }

  /* ── run one report ──────────────────────────────────────────────────────── */
  const runMatch = new RegExp(`^/rpt/reports/(${REPORT_KEY})$`).exec(url.pathname);
  if (req.method === 'GET' && runMatch) {
    if (!REPORT_PERSONAS.has(sess.persona)) {
      rec(`REJECT   ${url.pathname} persona=${sess.persona}`);
      json(res, 403, forbidden(sess.persona, 'read reports'));
      return true;
    }
    const key = runMatch[1]!;
    const def = await asUser(sess, async (q) =>
      (await q(ONE_REPORT_SQL, [key])).rows[0] as ReportDefinition | undefined);
    if (!def) {
      rec(`RPT-404  ${sess.persona} report=${key}`);
      json(res, 404, { error: 'unknown_report', message: `There is no report called "${key}". GET /rpt/reports lists the thirteen.` });
      return true;
    }

    const g = url.searchParams;
    let built;
    try {
      // AT-FIN-029 · which SHAPE of the answer this desk may have, ahead of building the SQL for it
      assertGrainAllowed(def, sess.persona, g.get('group_by'));
      built = buildReportQuery(def, {
        from: g.get('from'), to: g.get('to'), customer: g.get('customer'), mode: g.get('mode'),
        status: g.get('status'), route: g.get('route'), vendor: g.get('vendor'),
        ageing: g.get('ageing'), po: g.get('po'), groupBy: g.get('group_by'),
        limit: g.get('limit') ? Number(g.get('limit')) : null,
      });
    } catch (e) {
      if (e instanceof GrainNotPermittedError) {
        rec(`REJECT   ${url.pathname} persona=${sess.persona} ${e.message}`);
        json(res, 403, forbidden(sess.persona, `view ${key} at that grain`));
        return true;
      }
      if (e instanceof UnsupportedFilterError || e instanceof UnsupportedGroupingError) {
        rec(`RPT-400  ${sess.persona} report=${key} ${e.message}`);
        json(res, 400, { error: 'unsupported_filter', message: e.message, supported: def.filters, group_by: def.group_by_keys });
        return true;
      }
      if (e instanceof ProjectionOnlyViolation) {
        rec(`RPT-GUARD-TRIP ${key} ${e.message}`);
        json(res, 500, { error: 'projection_only_violation', message: e.message });
        return true;
      }
      throw e;
    }

    const started = Date.now();
    const rows = await asUser(sess, async (q) => (await q(built.sql, built.params as unknown[])).rows);
    const columns = rows.length ? Object.keys(rows[0]) : [];
    const totals = summariseRows(rows, built.grouped
      ? ['shipment_count', 'revenue_paise', 'disbursement_paise', 'cost_paise', 'gross_profit_paise', 'chargeable_weight']
      : def.total_columns);
    rec(`RPT-RUN  ${sess.persona} ${key}${built.grouped ? ` group_by=${g.get('group_by')}` : ''} -> ${rows.length} row(s) in ${Date.now() - started}ms`);
    json(res, 200, {
      report: {
        key: def.report_key, title: def.title, category: def.category, grain: def.grain,
        summary: def.summary, source_note: def.source_note,
        filters: def.filters, group_by_keys: def.group_by_keys,
        measure_columns: def.measure_columns, total_columns: def.total_columns,
        mono_columns: def.mono_columns,
      },
      generated_at: new Date().toISOString(),
      filters_applied: built.applied,
      grouped: built.grouped,
      count: rows.length,
      columns,
      totals,
      rows,
    });
    return true;
  }

  json(res, 404, { error: 'not_found' });
  return true;
};
