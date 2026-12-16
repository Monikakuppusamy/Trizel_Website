import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { handleProcessPendingInvoices } from './handler.ts';
import type { PendingInvoicesClient } from './handler.ts';

// Thin entry: the request handling, including who may call, lives in handler.ts so it can
// be tested with injected dependencies.
serve((req) =>
  handleProcessPendingInvoices(req, {
    serviceRoleKeys: [
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
      Deno.env.get('NEXT_SUPABASE_SERVICE_ROLE_KEY'),
    ],
    createClient: () =>
      createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
          Deno.env.get('NEXT_SUPABASE_SERVICE_ROLE_KEY') ||
          '',
        {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        },
      ) as unknown as PendingInvoicesClient,
    // getUser(token) asks the auth server; it rejects the anon key (no user) and any
    // forged or expired token.
    getUser: async (client, token) => {
      const { data, error } = await (
        client as unknown as ReturnType<typeof createClient>
      ).auth.getUser(token);
      return error || !data?.user ? null : data.user.id;
    },
    hasProcessPermission: async (client, userId, accountId) => {
      const { data } = await (
        client as unknown as ReturnType<typeof createClient>
      ).rpc('has_permission', {
        user_id: userId,
        account_id: accountId,
        permission_name: 'invoices.process',
      });
      return data === true;
    },
  })
);
