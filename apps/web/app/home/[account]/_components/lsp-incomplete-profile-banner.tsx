import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { FileTextIcon } from '@radix-ui/react-icons';
import Link from 'next/link';

export function LSPIncompleteProfileBanner() {
  return (
    <Alert className="mb-6 border-orange-200 bg-orange-50/50 dark:border-orange-800 dark:bg-orange-950/30">
      <FileTextIcon className="h-5 w-5 text-orange-600 dark:text-orange-400" />
      <AlertDescription className="flex items-center justify-between">
        <div>
          <p className="font-medium text-orange-900 dark:text-orange-100">
            Complete Your LSP Profile
          </p>
          <p className="text-sm text-orange-700 dark:text-orange-300 mt-1">
            Your LSP profile is incomplete. Complete it to unlock all features and enable customers to find you.
          </p>
        </div>
        <Button asChild size="sm" className="ml-4">
          <Link href="/onboarding/lsp">
            Complete Profile
          </Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}