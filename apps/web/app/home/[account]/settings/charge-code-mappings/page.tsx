
'use client';

import { Trans } from 'react-i18next';

import { Heading } from '@kit/ui/heading';
import { PageBody, PageHeader } from '@kit/ui/page';

import { ChargeCodeMappingsContainer } from './_components/charge-code-mappings-container';

function ChargeCodeMappingsPage() {
  return (
    <>
      <PageHeader
        title={<Trans i18nKey="chargeCodeMappings.title" />}
        description={<Trans i18nKey="chargeCodeMappings.description" />}
      />

      <PageBody>
        <ChargeCodeMappingsContainer />
      </PageBody>
    </>
  );
}

export default ChargeCodeMappingsPage;
