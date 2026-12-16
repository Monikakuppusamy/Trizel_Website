'use server';

import { z } from 'zod';

import { getMailer } from '@kit/mailers';
import { enhanceAction } from '@kit/next/actions';

import { ContactEmailSchema } from '../contact-email.schema';
import { renderContactFormEmail } from '../email-templates/contact-form-email';
import { renderContactAcknowledgmentEmail } from '../email-templates/contact-acknowledgment-email';

const contactEmail = z
  .string({
    description: `The email where you want to receive the contact form submissions.`,
    required_error:
      'Contact email is required. Please use the environment variable CONTACT_EMAIL.',
  })
  .parse(process.env.CONTACT_EMAIL);


const emailFrom = z
  .string({
    description: `The email sending address.`,
    required_error:
      'Sender email is required. Please use the environment variable EMAIL_SENDER.',
  })
  .parse(process.env.EMAIL_SENDER);

export const sendContactEmail = enhanceAction(
  async (data) => {
    const mailer = await getMailer();

    const submittedAt = new Date().toLocaleString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    });

    // Generate professional email template for admin
    const adminEmailHtml = renderContactFormEmail({
      name: data.name,
      email: data.email,
      message: data.message,
      submittedAt,
    });

    // Generate acknowledgment email template for sender
    const acknowledgmentEmailHtml = renderContactAcknowledgmentEmail({
      name: data.name,
      email: data.email,
      submittedAt,
    });

    // Send both emails in parallel
    await Promise.all([
      // Send to admin/contact email
      mailer.sendEmail({
        to: contactEmail,
        from: emailFrom,
        subject: `New Contact Form Submission from ${data.name}`,
        html: adminEmailHtml,
      }),
      // Send acknowledgment to sender
      mailer.sendEmail({
        to: data.email,
        from: emailFrom,
        subject: 'Thank You for Contacting Trizel AI',
        html: acknowledgmentEmailHtml,
      }),
    ]);

    return {};
  },
  {
    schema: ContactEmailSchema,
    auth: false,
  },
);
