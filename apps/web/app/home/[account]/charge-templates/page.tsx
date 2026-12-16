import { use } from 'react';

import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { ChargeTemplatesList } from './_components/charge-templates-list';
import { CreateChargeTemplateButton } from './_components/create-charge-template-button';
import { requireAccountType } from '../_lib/server/require-account-type';

interface ChargeTemplatesPageProps {
  params: Promise<{ account: string }>;
}

function ChargeTemplatesPage({ params }: ChargeTemplatesPageProps) {
  const { account } = use(params);
  // Charge templates are an LSP's own (TRZ-530): any other account is answered 404 on the server.
  const workspace = use(requireAccountType(account, 'lsp'));

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'Charge Templates'} />}
        description={
          <span className="text-muted-foreground">
            Create and manage reusable charge templates for quick rate card setup
          </span>
        }
      />
      <PageBody>
        <div className="flex flex-col gap-4">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-medium">
                Manage Charge Templates
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Define standard charges that can be quickly applied to rate cards
              </p>
            </div>
            <CreateChargeTemplateButton accountId={workspace.account.id} />
          </div>
          <ChargeTemplatesList accountId={workspace.account.id} />
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(ChargeTemplatesPage);