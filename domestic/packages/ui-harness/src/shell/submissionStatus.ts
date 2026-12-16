/**
 * What an invoice's status reads as when the tenant keeps receivables elsewhere.
 *
 * "PAID" is a conclusion drawn from receipts, and a company that keeps its receipts in its own accounting system has none
 * here, so a row that still says PAID (a receipt was recorded before the switch was turned off) shows the step that was
 * actually recorded instead: Couriered if a courier date exists, else Submitted if a submission date exists, else Pending.
 * Every other status is returned unchanged.
 *
 * ONE RULE, used by the finance Invoice Submission screen and its filter, the Invoice Submission report, and (as an identical
 * copy, because a browser bundle cannot import the server) demo-api/submissionStatus.ts for the customer portal. The portal's
 * invoice rows carry no courier date, so there the rule can only reach Submitted or Pending. A unit test runs one table
 * through both copies so they cannot drift.
 */
export function shownStatus(
  status: string,
  dates: { submission_date?: string | null | undefined; courier_date?: string | null | undefined },
): string {
  if (status !== 'PAID') return status;
  return dates.courier_date ? 'COURIERED' : dates.submission_date ? 'SUBMITTED' : 'PENDING';
}
