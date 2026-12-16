import { Alert, AlertDescription } from '@kit/ui/alert';

/**
 * TRZ-359 · said on a screen whose list (or the totals beside it) stopped at the most rows one request reads
 * (fetchAllRows' ceiling in ~/lib/server/fetch-all-rows.ts). Renders nothing when the list is complete.
 */
export function ListCutNotice({
  truncated,
  shown,
  noun,
}: {
  truncated: boolean;
  /** How many rows the list and its totals are computed from. */
  shown: number;
  /** What the list holds, plural: "shipments", "invoices", "tasks". */
  noun: string;
}) {
  if (!truncated) return null;

  return (
    <Alert data-test="list-cut-notice">
      <AlertDescription>
        Showing the first {shown.toLocaleString()} {noun} only, and the counts
        here are based on those. Narrow the filters to see the rest.
      </AlertDescription>
    </Alert>
  );
}
