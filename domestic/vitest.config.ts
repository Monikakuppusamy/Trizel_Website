import { defineConfig } from 'vitest/config';
// Every suite here is a DB-integration suite: it opens a real Postgres connection and
// makes dozens to hundreds of round trips, and several also drive the demo API over HTTP.
// vitest's 5s default was never a decision, and on 23-Aug it made the clean-room's verdict
// depend on machine load: the SAME merged tree produced FAIL then PASS on two consecutive
// runs, with all five "failures" reading `Test timed out in 5000ms` and the derived ones
// cascading from shared seeded state. A verification whose answer changes with the load
// average is not a verification. 30s is chosen to be well clear of the slowest legitimate
// test (the PLT negative-path sweep, ~18s of real work under load) while still catching a
// genuine hang. Raising it does not weaken any assertion: proven by breaking one of the
// tests that used to time out and confirming it now fails on the assertion instead.
export default defineConfig({
  test: {
    globals: true,
    include: ['packages/**/tests/**/*.test.ts', 'packages/demo-api/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
