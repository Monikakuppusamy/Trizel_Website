/**
 * Minimal local stand-ins for the platform's @kit packages, so the drop-in
 * action file typechecks HERE. On landing (D-GIT) these imports resolve to the
 * real packages and this stub is deleted — it declares nothing the real
 * packages don't.
 */
declare module '@kit/next/actions' {
  import type { z } from 'zod';
  export function enhanceAction<Schema extends z.ZodType, Result>(
    fn: (data: z.infer<Schema>, user: { id: string }) => Promise<Result>,
    config: { auth: true; schema: Schema },
  ): (input: z.infer<Schema>) => Promise<Result>;
}
declare module '@kit/supabase/server-client' {
  export function getSupabaseServerClient(): {
    rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    from: (table: string) => any;
  };
}
