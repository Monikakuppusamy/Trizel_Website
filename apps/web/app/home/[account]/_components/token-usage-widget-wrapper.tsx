'use client';

import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';
import { TokenUsageWidget } from '@kit/token-usage';

interface TokenUsageWidgetWrapperProps {
  accountSlug: string;
}

export function TokenUsageWidgetWrapper({ accountSlug }: TokenUsageWidgetWrapperProps) {
  const workspace = useTeamAccountWorkspace();
  const accountId = workspace?.account?.id;

  if (!accountId) {
    return null;
  }

  return (
    <TokenUsageWidget
      accountId={accountId}
      accountSlug={accountSlug}
      showDetailsButton={true}
      timeRange="month"
    />
  );
}
