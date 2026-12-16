import type { Page, Request, Response } from '@playwright/test';

/** What one load of one page measured. Times are milliseconds from the start of the navigation. */
export type PageSample = {
  ttfb: number;
  domContentLoaded: number;
  load: number;
  lcp: number | null;
  /** From the start of `page.goto` to the last network activity (request, response, finished or failed): when the page finished loading data. Excludes the 500 ms quiet window `networkidle` waits for. */
  settled: number;
  requests: number;
  /** Requests the browser sent straight to Supabase (REST, RPC, auth, storage, realtime). */
  browserToDatabase: number;
  /** Next.js server action calls (POST with a `next-action` header). */
  serverActions: number;
};

const SUPABASE_PATH = /\/(rest|auth|storage|realtime|functions)\/v1\//;

/**
 * TRZ-326 · signs in and times pages. Read-only: it navigates and measures, and never clicks anything that
 * writes. A page object, as apps/e2e/AGENTS.md asks.
 */
export class PageTimingPageObject {
  constructor(
    private readonly page: Page,
    private readonly supabaseHost: string | null,
  ) {}

  /**
   * Signs in through the real form. The form can reset its fields while it hydrates, so the values are typed
   * again until they stick before submitting.
   */
  async signIn(email: string, password: string): Promise<void> {
    await this.page.goto('/auth/sign-in');
    await this.page.waitForLoadState('networkidle');
    for (let i = 0; i < 5; i++) {
      await this.page.fill('input[name="email"]', email);
      await this.page.fill('input[name="password"]', password);
      await this.page.waitForTimeout(300);
      const kept = (await this.page.inputValue('input[name="email"]')) === email
        && (await this.page.inputValue('input[name="password"]')) === password;
      if (kept) break;
    }
    await this.page.click('button[type="submit"]');
    await this.page.waitForURL((url) => !url.pathname.startsWith('/auth/sign-in'), { timeout: 60_000 });
    if (this.page.url().includes('/auth/verify')) {
      throw new Error('This account needs a second factor (MFA). Use a measurement user without MFA, or sign in by hand and reuse its storage state.');
    }
  }

  /**
   * The detail page of the first row on a list page, or null when the list is empty. The invoice list renders
   * real links; the PO and shipment tables open a row with a click handler (router.push), so when no link matches,
   * the identifier cell of the first data row (the PO number, or the shipment's first cell) is clicked and the URL
   * it lands on is read. Never the centre of the row: for a user who can assign, the PO row holds cells that stop
   * the click and open the "Assign to an LSP" drawer, one click from a write. Opening a row only navigates.
   *
   * A list that has data rows but whose click does not reach a detail page throws; it is never skipped quietly.
   */
  async firstDetailPath(listPath: string, linkPattern: RegExp): Promise<string | null> {
    await this.page.goto(listPath);
    await this.page.waitForLoadState('networkidle');
    const hrefs = await this.page.$$eval('a[href]', (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
    const linked = hrefs.map((h) => h.split('?')[0]!).find((h) => linkPattern.test(h));
    if (linked) return linked;

    // Data rows only: the empty-state row has no data-test, so an empty list gives null.
    const row = this.page.locator('[data-test="po-table-row"], [data-test^="shipment-row-"]').first();
    if ((await row.count()) === 0) return null;
    const idCell = row.locator('td.font-medium').first();
    if ((await idCell.count()) === 0) {
      throw new Error(`${listPath}: the first row has no identifier cell to click, so its detail page cannot be opened`);
    }
    await idCell.click();
    try {
      await this.page.waitForURL((url) => linkPattern.test(url.pathname), { timeout: 15_000 });
    } catch {
      throw new Error(`${listPath}: clicking the first row's identifier cell did not reach a detail page (now at ${new URL(this.page.url()).pathname})`);
    }
    return new URL(this.page.url()).pathname;
  }

  /** One full load of one page, timed. */
  async timeOnce(path: string): Promise<PageSample> {
    let requests = 0;
    let browserToDatabase = 0;
    let serverActions = 0;
    const onRequest = (r: Request) => {
      requests += 1;
      const url = new URL(r.url());
      if ((this.supabaseHost && url.host === this.supabaseHost) || SUPABASE_PATH.test(url.pathname)) browserToDatabase += 1;
      if (r.method() === 'POST' && r.headers()['next-action']) serverActions += 1;
    };

    // `settled` is the time to the last network activity, not the time Playwright's `networkidle` resolves:
    // that wait ends only after a 500 ms quiet window, which would be added to every sample.
    const started = performance.now();
    let lastActivity = started;
    const onActivity = () => {
      lastActivity = performance.now();
    };
    this.page.on('request', onRequest);
    this.page.on('request', onActivity);
    this.page.on('response', onActivity);
    this.page.on('requestfinished', onActivity);
    this.page.on('requestfailed', onActivity);

    let response: Response | null;
    try {
      response = await this.page.goto(path, { waitUntil: 'load' });
      await this.page.waitForLoadState('networkidle');
    } finally {
      this.page.off('request', onRequest);
      this.page.off('request', onActivity);
      this.page.off('response', onActivity);
      this.page.off('requestfinished', onActivity);
      this.page.off('requestfailed', onActivity);
    }
    const settled = Math.round(lastActivity - started);

    if (!response || response.status() >= 400) {
      throw new Error(`${path} answered ${response?.status() ?? 'nothing'}`);
    }
    if (this.page.url().includes('/auth/sign-in')) {
      throw new Error(`${path} sent the browser back to sign-in: the session is not valid for this page`);
    }

    const nav = await this.page.evaluate(async () => {
      const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const lcp = await new Promise<number | null>((resolve) => {
        try {
          new PerformanceObserver((list) => {
            const entries = list.getEntries();
            resolve(entries.length ? entries[entries.length - 1]!.startTime : null);
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          setTimeout(() => resolve(null), 1000);
        } catch {
          resolve(null);
        }
      });
      return {
        ttfb: n ? n.responseStart : 0,
        domContentLoaded: n ? n.domContentLoadedEventEnd : 0,
        load: n ? n.loadEventEnd : 0,
        lcp,
      };
    });

    return { ...nav, settled, requests, browserToDatabase, serverActions };
  }
}
