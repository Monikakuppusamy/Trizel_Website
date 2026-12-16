import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@kit/supabase/database';

/**
 * @name filterGrantableRoles
 * @description Keeps the roles the signed-in user may grant on this account, asking the database the
 * same two questions the invitation and role-change checks ask (dom135): is the role one that belongs
 * to a party outside the account, and is it `owner` while the user is not the primary owner. The
 * dialogs then never offer an option that is certain to be refused. Anything but a clear "no" hides
 * the role, as the checks refuse on anything but a clear "no".
 */
export async function filterGrantableRoles(
  client: SupabaseClient<Database>,
  accountId: string,
  roles: string[],
) {
  const answers = await Promise.all(
    roles.map(async (role) => {
      const [outsideParty, ownerRefused] = await Promise.all([
        client.rpc('trz_outside_party_grant_refused', {
          p_account: accountId,
          p_role: role,
        }),
        client.rpc('trz_owner_grant_refused', {
          p_account: accountId,
          p_role: role,
        }),
      ]);

      const grantable =
        !outsideParty.error &&
        outsideParty.data === false &&
        !ownerRefused.error &&
        ownerRefused.data === false;

      return { role, grantable };
    }),
  );

  return answers.filter((answer) => answer.grantable).map((a) => a.role);
}
