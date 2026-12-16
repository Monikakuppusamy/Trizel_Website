'use client';

import { GitBranch } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@kit/ui/tooltip';

import { EnhancedVersionDialog } from './enhanced-version-dialog';

interface SmartVersionButtonProps {
  rateCardId: string;
  rateCardName: string;
  accountSlug: string;
  approvalStatus: string;
  isTemplate?: boolean;
  size?: 'default' | 'sm' | 'lg';
  variant?: 'default' | 'outline' | 'ghost';
  showAsIcon?: boolean;
  isVendor?: boolean;
  accountType?: 'lsp' | 'shipper';
}

export function SmartVersionButton({
  rateCardId,
  rateCardName,
  accountSlug,
  approvalStatus,
  isTemplate = false,
  size = 'sm',
  variant = 'ghost',
  showAsIcon = false,
  isVendor = false,
  accountType,
}: SmartVersionButtonProps) {
  // Show version button for approved or rejected rate cards AND only for vendors/LSPs
  // Shippers should not see the version button
  const shouldShow = (approvalStatus === 'approved' || approvalStatus === 'rejected') && (accountType === 'lsp' || isVendor);

  if (!shouldShow) {
    return null;
  }

  const getButtonContent = () => {
    if (showAsIcon) {
      return <GitBranch className="h-4 w-4" />;
    }
    return (
      <>
        <GitBranch className="mr-2 h-4 w-4" />
        Create Version
      </>
    );
  };

  const getTooltipText = () => {
    if (approvalStatus === 'approved') {
      return 'Rate card is approved - versioning required for changes';
    }
    if (approvalStatus === 'rejected') {
      return 'Rate card was rejected - create a new version to address feedback';
    }
    return 'Create new version';
  };

  const button = (
    <Button 
      variant={variant} 
      size={size}
      title="Create New Version"
    >
      {getButtonContent()}
    </Button>
  );

  // Temporarily render without tooltip to debug
  return (
    <EnhancedVersionDialog
      rateCardId={rateCardId}
      rateCardName={rateCardName}
      accountSlug={accountSlug}
      isTemplate={isTemplate}
      approvalStatus={approvalStatus}
      trigger={button}
    />
  );
}