/// <reference types="vite/client" />

/** TRZ-322 · true only when Vite was started with TRIZEL_DEMO_SEATS=1 (demoSeats.ts). */
declare const __DEMO_SEATS__: boolean;

/** TRZ-335 · the platform sign-in's two public values. Both set: the desk signs in with Supabase Auth. */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
