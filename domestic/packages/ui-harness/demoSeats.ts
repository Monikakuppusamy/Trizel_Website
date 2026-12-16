/**
 * TRZ-322 · whether the desks' sign-in forms start filled in with a demo seat.
 *
 * Off unless whoever starts Vite sets TRIZEL_DEMO_SEATS=1, and the desks also require import.meta.env.DEV, so a seat
 * is filled in only by a dev server that asked for it. Every vite.*.config.ts passes this to `define`, which replaces
 * __DEMO_SEATS__ with a literal at build time; with the literal false the minifier drops the seat strings entirely,
 * so a build that forgot to set NODE_ENV=production still ships none.
 */
export function demoSeatsDefine(env: Record<string, string | undefined> = process.env) {
  return { __DEMO_SEATS__: JSON.stringify(env.TRIZEL_DEMO_SEATS === '1') };
}
