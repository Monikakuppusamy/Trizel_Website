import { Spinner } from '@kit/ui/spinner';
import { PageBody } from '@kit/ui/page';

export default function Loading() {
  return (
    <PageBody>
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner className="h-8 w-8" />
      </div>
    </PageBody>
  );
}
