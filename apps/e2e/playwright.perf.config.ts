import { defineConfig, devices } from '@playwright/test';

/**
 * TRZ-326 · the page timing run. Separate from playwright.config.ts on purpose: no global setup or teardown,
 * no retries (a retry would hide a slow first load), one worker (timings must not compete), and nothing
 * here writes data, so it is safe to point at a deployed environment. Run it with `pnpm --filter web-e2e perf`
 * and the variables listed in perf/page-timing.spec.ts.
 */
export default defineConfig({
  testDir: './perf',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 30 * 60 * 1000,
  use: {
    baseURL: process.env.PERF_BASE_URL || 'http://localhost:3000',
    navigationTimeout: 60 * 1000,
    testIdAttribute: 'data-test',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  // PERF_BROWSER_CHANNEL=chrome (or msedge) uses the browser installed on the machine instead of Playwright's own.
  projects: [{
    name: 'chromium',
    use: { ...devices['Desktop Chrome'], ...(process.env.PERF_BROWSER_CHANNEL ? { channel: process.env.PERF_BROWSER_CHANNEL } : {}) },
  }],
});
