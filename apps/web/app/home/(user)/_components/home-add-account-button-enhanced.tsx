'use client';

import { useState } from 'react';

import { CreateTeamAccountDialogEnhanced } from '@kit/team-accounts/components';
import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';

export function HomeAddAccountButtonEnhanced(props: { className?: string }) {
  const [isAddingAccount, setIsAddingAccount] = useState(false);

  return (
    <>
      <Button
        className={props.className}
        onClick={() => setIsAddingAccount(true)}
      >
        <Trans i18nKey={'account:createAccountButtonLabel'} />
      </Button>

      <CreateTeamAccountDialogEnhanced
        isOpen={isAddingAccount}
        setIsOpen={setIsAddingAccount}
      />
    </>
  );
}