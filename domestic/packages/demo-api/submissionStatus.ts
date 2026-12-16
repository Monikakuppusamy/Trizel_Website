/**
 * The server's copy of ui-harness/src/shell/submissionStatus.ts: what an invoice's status reads as when the tenant keeps
 * receivables elsewhere ("PAID" comes from receipts it does not keep here, so the recorded step is shown instead). Kept
 * identical on purpose and pinned by submissionStatus.test.ts. The customer portal's rows have no courier date.
 */
export function shownStatus(
  status: string,
  dates: { submission_date?: string | null | undefined; courier_date?: string | null | undefined },
): string {
  if (status !== 'PAID') return status;
  return dates.courier_date ? 'COURIERED' : dates.submission_date ? 'SUBMITTED' : 'PENDING';
}
