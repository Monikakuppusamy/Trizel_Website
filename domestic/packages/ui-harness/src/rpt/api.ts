/**
 * The reports screen's only data path: the demo API on 8794, called as a real authenticated session
 * (RLS in force server-side). Vite proxies /auth and /rpt to it, so this file has no base URL and no
 * mock anywhere.
 *
 * DEMO ONLY: sign-in is field_personas username + secret (Supabase Auth replaces it on landing,
 * T-1602). The token lives in memory for the tab's lifetime, never in localStorage.
 */
// The auth client (tokens, refresh, sign-out) is shared by all five desk surfaces: ../shell/session.ts.
// These names are re-exported so no screen import changes.
import { ApiError, authedFetch } from '../shell/session';
export { ApiError, authedFetch, authHeaders, signIn, signOut, currentSession, onSessionExpired } from '../shell/session';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await authedFetch(path, init);
  if (!r.ok) {
    const body = await r.json().catch(() => ({} as any));
    throw new ApiError(body.message ?? `The server could not load ${path}.`, r.status);
  }
  return r.json() as Promise<T>;
}

/* ── the shapes the screens read ─────────────────────────────────────── */

export type Category = 'operational' | 'financial' | 'management';

export interface ReportMeta {
  report_key: string;
  title: string;
  category: Category;
  sort_order: number;
  view_name: string;
  grain: string;
  summary: string;
  /** Where the definition came from, and what had to be assumed. Shown, not hidden. */
  source_note: string;
  filters: string[];
  group_by_keys: string[];
  measure_columns: string[];
  total_columns: string[];
  mono_columns: string[];
}

export interface ProjectionState {
  last_event_id: string | number;
  last_full_refresh_at: string | null;
  last_incremental_at: string | null;
  shipment_rows: number; invoice_rows: number; invoice_lr_rows: number; cost_rows: number; po_rows: number;
  last_error: string | null;
}

export interface ReportIndex {
  reports: ReportMeta[];
  projection: ProjectionState | null;
  events_behind: number | null;
  guard_violations: Array<{ report_key: string; referenced_relation: string }>;
}

export interface ReportRun {
  report: Pick<ReportMeta, 'title' | 'category' | 'grain' | 'summary' | 'source_note' | 'filters'
    | 'group_by_keys' | 'measure_columns' | 'total_columns' | 'mono_columns'> & { key: string };
  generated_at: string;
  filters_applied: Record<string, unknown>;
  grouped: boolean;
  count: number;
  columns: string[];
  totals: Record<string, number>;
  rows: Array<Record<string, unknown>>;
}

/** The filter model, exactly the keys the API accepts (packages/domain/src/reportQuery.ts). */
export interface Filters {
  from?: string; to?: string; customer?: string; mode?: string; status?: string;
  route?: string; vendor?: string; ageing?: string; po?: string; group_by?: string;
}

export const getIndex = () => call<ReportIndex>('/rpt/reports');

export function runReport(key: string, filters: Filters, limit = 500) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v);
  q.set('limit', String(limit));
  return call<ReportRun>(`/rpt/reports/${key}?${q.toString()}`);
}

export const rebuildProjection = () =>
  call<{ mode: string; shipments: number; invoices: number; pos: number }>('/rpt/projection/refresh', { method: 'POST' });

export const catchUpProjection = () =>
  call<{ mode: string; events: number; shipments: number }>('/rpt/projection/consume', { method: 'POST' });
