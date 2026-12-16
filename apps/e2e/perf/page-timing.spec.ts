/**
 * TRZ-326 · time the main Lovisa pages, so they can be measured from Australia against the Sydney deployment
 * (CR-47) in Stage 3 and again in Stage 4. The plan, the page list and the open decisions are in
 * docs/application/05-page-timing.md.
 *
 * Read-only: it signs in and opens pages; it creates, changes and deletes nothing.
 *
 *   PERF_BASE_URL        the deployment to measure (default http://localhost:3000)
 *   PERF_EMAIL           a Lovisa user with read access to every page and NO second factor
 *   PERF_PASSWORD        that user's password (pass it in the environment; never commit it)
 *   PERF_ACCOUNT_SLUG    the shipper account's slug (default lovisa-corp, the local seed)
 *   PERF_SUPABASE_URL    the deployment's Supabase URL, to count the browser's direct database calls
 *   PERF_RUNS            timed loads per page after one warm-up (default 5)
 *   PERF_LABEL           a name for this run, e.g. sydney-from-sydney (default local)
 *   PERF_FROM            where the browser ran, in words, e.g. "laptop, Sydney office, NBN" (recorded as given)
 *   PERF_BUDGET_MS       the budget Sai sets, compared with each page's median "settled" time (optional)
 *   PERF_ENFORCE         "true" to fail the run when a page is over budget (default: report only)
 *   PERF_OUT_DIR         where the results go (default perf-results, which git ignores)
 *   PERF_BROWSER_CHANNEL "chrome" or "msedge" to use the browser installed on the machine (optional)
 *
 * Run:  pnpm --filter web-e2e perf
 */
import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { LOVISA_PAGES } from './pages';
import { PageTimingPageObject, type PageSample } from './page-timing.po';

const env = process.env;
const EMAIL = env.PERF_EMAIL;
const PASSWORD = env.PERF_PASSWORD;
const SLUG = env.PERF_ACCOUNT_SLUG || 'lovisa-corp';
const parseRuns = (raw: string | undefined): number => {
  if (raw === undefined || raw.trim() === '') return 5;
  if (!/^[1-9][0-9]*$/.test(raw.trim())) {
    throw new Error(`PERF_RUNS must be a positive whole number (for example 5), got "${raw}"`);
  }
  return Number(raw.trim());
};
const RUNS = parseRuns(env.PERF_RUNS);
const LABEL = (env.PERF_LABEL || 'local').replace(/[^a-z0-9._-]+/gi, '-');
const BUDGET = env.PERF_BUDGET_MS ? Number(env.PERF_BUDGET_MS) : null;
const ENFORCE = env.PERF_ENFORCE === 'true';
const OUT_DIR = env.PERF_OUT_DIR || 'perf-results';
const SUPABASE_HOST = env.PERF_SUPABASE_URL ? new URL(env.PERF_SUPABASE_URL).host : null;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};
const p90 = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)]!;
};

type PageResult = {
  id: string;
  name: string;
  path: string | null;
  skipped?: string;
  samples?: PageSample[];
  median?: { ttfb: number; lcp: number | null; settled: number };
  p90Settled?: number;
  browserToDatabase?: number;
  serverActions?: number;
  overBudget?: boolean;
};

test.describe('TRZ-326 · Lovisa page timing', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PERF_EMAIL and PERF_PASSWORD to run the page timing.');

  test('time every agreed page and record the result', async ({ page, baseURL }) => {
    const timer = new PageTimingPageObject(page, SUPABASE_HOST);
    await timer.signIn(EMAIL!, PASSWORD!);

    const results: PageResult[] = [];
    for (const p of LOVISA_PAGES) {
      let path: string | null = p.path.replace('{slug}', SLUG);
      if (p.detailFrom) {
        path = await timer.firstDetailPath(p.detailFrom.listPath.replace('{slug}', SLUG), p.detailFrom.linkPattern);
        if (!path) {
          results.push({ id: p.id, name: p.name, path: null, skipped: 'the list page has no row to open' });
          continue;
        }
      }
      try {
        await timer.timeOnce(path); // warm-up: compiles on a dev server, fills caches on a deployment
        const samples: PageSample[] = [];
        for (let i = 0; i < RUNS; i++) samples.push(await timer.timeOnce(path));
        const settled = samples.map((s) => s.settled);
        const lcps = samples.map((s) => s.lcp).filter((v): v is number => v !== null);
        const r: PageResult = {
          id: p.id, name: p.name, path, samples,
          median: { ttfb: Math.round(median(samples.map((s) => s.ttfb))), lcp: lcps.length ? Math.round(median(lcps)) : null, settled: median(settled) },
          p90Settled: p90(settled),
          browserToDatabase: median(samples.map((s) => s.browserToDatabase)),
          serverActions: median(samples.map((s) => s.serverActions)),
        };
        if (BUDGET !== null) r.overBudget = r.median!.settled > BUDGET;
        results.push(r);
      } catch (e) {
        results.push({ id: p.id, name: p.name, path, skipped: (e as Error).message });
      }
    }

    const run = {
      task: 'TRZ-326', label: LABEL, from: env.PERF_FROM || 'not stated', baseURL, account: SLUG, runsPerPage: RUNS,
      budgetMs: BUDGET, at: new Date().toISOString(), results,
    };
    mkdirSync(OUT_DIR, { recursive: true });
    const stem = join(OUT_DIR, `${run.at.replace(/[:.]/g, '-')}-${LABEL}`);
    writeFileSync(`${stem}.json`, JSON.stringify(run, null, 2));
    writeFileSync(`${stem}.md`, toMarkdown(run));
    console.log(`\n${toMarkdown(run)}\nWritten: ${stem}.json and ${stem}.md`);

    const timed = results.filter((r) => r.samples);
    expect(timed.length, 'at least one page was timed').toBeGreaterThan(0);
    if (ENFORCE && BUDGET !== null) {
      expect(timed.filter((r) => r.overBudget).map((r) => `${r.name} ${r.median!.settled} ms`), `pages over the ${BUDGET} ms budget`).toEqual([]);
    }
  });
});

function toMarkdown(run: { label: string; from: string; baseURL?: string; account: string; runsPerPage: number; budgetMs: number | null; at: string; results: PageResult[] }): string {
  const lines = [
    `### TRZ-326 page timing · ${run.label}`,
    '',
    `- Deployment: ${run.baseURL} · account \`${run.account}\``,
    `- Browser ran from: ${run.from}`,
    `- When: ${run.at} · ${run.runsPerPage} timed loads per page after one warm-up`,
    `- Budget: ${run.budgetMs === null ? 'not set (Sai sets it before the measurement)' : `${run.budgetMs} ms, median settled time`}`,
    '',
    '| Page | Median TTFB | Median LCP | Median settled | p90 settled | Browser → database calls | Server actions | Budget |',
    '|---|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const r of run.results) {
    if (!r.samples) {
      lines.push(`| ${r.name} | | | | | | | skipped: ${r.skipped} |`);
      continue;
    }
    const m = r.median!;
    lines.push(`| ${r.name} | ${m.ttfb} ms | ${m.lcp === null ? 'n/a' : `${m.lcp} ms`} | ${m.settled} ms | ${r.p90Settled} ms | ${r.browserToDatabase} | ${r.serverActions} | ${r.overBudget === undefined ? '' : r.overBudget ? '**over**' : 'within'} |`);
  }
  return lines.join('\n') + '\n';
}
