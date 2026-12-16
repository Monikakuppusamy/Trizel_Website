/**
 * How the status route answers when the database refuses a status change.
 *
 * The trigger on incoming_emails raises SQLSTATE 54000 when a mail has used its signed-in
 * retries, 55000 when a Retry comes within 60 seconds of the mail's last change, and 42501
 * for any other refused change. PostgREST passes the code through as `error.code`.
 */
export function statusUpdateErrorResponse(
  code: string | null | undefined,
): { status: number; message: string } {
  switch (code) {
    case '54000':
      return {
        status: 429,
        message:
          'This email has already been retried 3 times. Please contact support, or ask the sender to send it again.',
      };
    case '55000':
      return {
        status: 429,
        message: 'This email changed less than a minute ago. Please wait a minute and retry.',
      };
    case '42501':
      return { status: 403, message: 'You cannot make this change to this email.' };
    default:
      return { status: 500, message: 'Failed to update incoming email status' };
  }
}
