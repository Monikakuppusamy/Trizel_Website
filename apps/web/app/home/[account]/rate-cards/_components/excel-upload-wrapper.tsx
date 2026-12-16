'use client';

import { ExcelUpload } from './excel-upload';
import { useContext } from 'react';
import { TeamAccountWorkspaceContext } from '@kit/team-accounts/components';

interface ExcelUploadWrapperProps {
  accountSlug: string;
}

export function ExcelUploadWrapper({ accountSlug }: ExcelUploadWrapperProps) {
  const workspace = useContext(TeamAccountWorkspaceContext);
  const userIsSuperAdmin = workspace?.user?.app_metadata?.role === 'super-admin';

  const handleUploadComplete = () => {
    // Refresh the page or redirect to list view
    window.location.href = `/home/${accountSlug}/rate-cards?tab=list`;
  };

  return (
    <ExcelUpload 
      accountSlug={accountSlug}
      onUploadComplete={handleUploadComplete}
      userIsSuperAdmin={userIsSuperAdmin}
    />
  );
}
