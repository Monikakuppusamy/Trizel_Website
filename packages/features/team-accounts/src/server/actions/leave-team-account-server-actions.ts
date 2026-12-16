'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { LeaveTeamAccountSchema } from '../../schema/leave-team-account.schema';
import { createLeaveTeamAccountService } from '../services/leave-team-account.service';

export const leaveTeamAccountAction = enhanceAction(
  async (formData: FormData, user) => {
    const body = Object.fromEntries(formData.entries());
    const params = LeaveTeamAccountSchema.parse(body);

    // TRZ-314: the caller's own session deletes the caller's own membership; accounts_memberships_delete admits
    // user_id = auth.uid(), so the service-role client is not needed.
    const service = createLeaveTeamAccountService(getSupabaseServerClient());

    await service.leaveTeamAccount({
      accountId: params.accountId,
      userId: user.id,
    });

    revalidatePath('/home/[account]', 'layout');

    return redirect('/home');
  },
  {},
);
