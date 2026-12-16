'use client';

import { useEffect } from 'react';
import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { AlertTriangle } from 'lucide-react';
import { PageBody } from '@kit/ui/page';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('My Rate Cards Error:', error);
  }, [error]);

  return (
    <PageBody>
      <Card className="max-w-md mx-auto mt-8">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <AlertTriangle className="h-12 w-12 text-destructive mb-4" />
          <h2 className="text-lg font-semibold mb-2">Something went wrong!</h2>
          <p className="text-sm text-muted-foreground text-center mb-6">
            We couldn&apos;t load your rate cards. Please try again.
          </p>
          <Button onClick={reset} variant="outline">
            Try again
          </Button>
        </CardContent>
      </Card>
    </PageBody>
  );
}