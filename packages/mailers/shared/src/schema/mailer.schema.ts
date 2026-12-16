import { z } from 'zod';

// Optional attachment — content is base64-encoded so it can be passed through
// both the Resend HTTP API (expects base64 `content`) and Nodemailer (accepts
// a base64 string with `encoding: 'base64'`).
export const MailerAttachmentSchema = z.object({
  filename: z.string().min(1),
  content: z.string().min(1),
  contentType: z.string().optional(),
});

export const MailerSchema = z
  .object({
    to: z.string().email(),
    // this is not necessarily formatted
    // as an email so we type it loosely
    from: z.string().min(1),
    subject: z.string(),
    attachments: z.array(MailerAttachmentSchema).optional(),
  })
  .and(
    z.union([
      z.object({
        text: z.string(),
      }),
      z.object({
        html: z.string(),
      }),
    ]),
  );
