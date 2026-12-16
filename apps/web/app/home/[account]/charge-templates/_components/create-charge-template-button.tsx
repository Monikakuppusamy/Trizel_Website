'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';

interface CreateChargeTemplateButtonProps {
  accountId: string;
}

export function CreateChargeTemplateButton({ accountId }: CreateChargeTemplateButtonProps) {
  const params = useParams();
  const accountSlug = params.account as string;

  return (
    <Button asChild>
      <Link href={`/home/${accountSlug}/charge-templates/new`}>
        <Plus className="h-4 w-4 mr-2" />
        <Trans i18nKey="Create Template" />
      </Link>
    </Button>
  );
}
