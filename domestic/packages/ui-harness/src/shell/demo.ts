/// <reference types="vite/client" />
/**
 * Demo sign-in conveniences, switched off everywhere they are not wanted.
 *
 * The harnesses used to ship with the seat's username and secret already typed into the sign-in form,
 * and the administration page printed four seats with their secrets underneath. That is a convenience
 * for the person building the screen and an embarrassment in front of anyone else. Credentials are now
 * prefilled, and seat secrets printed, ONLY when the page is served by `vite` in development
 * (import.meta.env.DEV) AND whoever started Vite asked for seats with TRIZEL_DEMO_SEATS=1 (TRZ-322,
 * ../../demoSeats.ts, which every vite.*.config.ts passes to `define` as __DEMO_SEATS__). A build that
 * forgot NODE_ENV=production is still a development build, so DEV alone is not enough: the opt-in is what
 * keeps the seats out of it (tests/productionBundle.test.ts builds exactly that case). The demo cockpit's
 * VITE_DEMO_AUTOLOGIN=1 no longer turns the seats on by itself; a cockpit that wants them prefilled runs the
 * dev server with TRIZEL_DEMO_SEATS=1.
 *
 * THE LITERALS ARE REMOVED FROM A PRODUCTION BUNDLE, not merely unused. Both operands below are replaced by
 * Vite at build time (__DEMO_SEATS__ by `define`, import.meta.env.DEV by Vite itself), so without the opt-in
 * DEMO_CONVENIENCE folds to the constant `false` and Rollup drops every branch it guards. That only works if
 * each seat is written as `DEMO_CONVENIENCE ? { username: '...', password: '...' } : BLANK_SEAT` at its call site, which is why there
 * is no `demoSeat(username, password)` helper here: a function call evaluates its arguments, so the secret
 * would survive in the bundle. Checked by building all five surfaces and grepping the output.
 */
export const DEMO_CONVENIENCE: boolean = __DEMO_SEATS__ && import.meta.env.DEV === true;

/** What a sign-in form starts with when demo conveniences are off. */
export const BLANK_SEAT = { username: '', password: '' } as const;
