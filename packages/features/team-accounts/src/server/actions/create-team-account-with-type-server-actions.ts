'use server';

import { redirect } from 'next/navigation';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';

import { CreateTeamWithTypeSchema } from '../../schema/create-team-with-type.schema';
import { createCreateTeamAccountService } from '../services/create-team-account.service';

export const createTeamAccountWithTypeAction = enhanceAction(
  async ({ name, accountType }, user) => {
    const logger = await getLogger();
    const service = createCreateTeamAccountService();

    const ctx = {
      name: 'team-accounts.create-with-type',
      userId: user.id,
      accountName: name,
      accountType,
    };

    logger.info(ctx, `Creating ${accountType} account...`);

    const { data, error } = await service.createNewOrganizationAccountWithType({
      name,
      userId: user.id,
      accountType,
    });

    if (error) {
      logger.error({ ...ctx, error }, `Failed to create ${accountType} account`);

      return {
        error: true,
      };
    }

    logger.info(ctx, `${accountType} account created`);

    const accountHomePath = '/home/' + data.slug;

    redirect(accountHomePath);
  },
  {
    schema: CreateTeamWithTypeSchema,
  },
);