'use server';

import { ContactEmailSchema } from '../contact-email.schema';

/**
 * Website-only version: there is no mail backend wired up, so the contact form
 * validates its input and then reports that sending is unavailable. To send real
 * email again, restore the mailer-based action from git history
 * (branch `main`, same path).
 */
export async function sendContactEmail(input: unknown) {
  ContactEmailSchema.parse(input);

  throw new Error(
    'The contact form is not connected to email in this version of the site.',
  );
}
