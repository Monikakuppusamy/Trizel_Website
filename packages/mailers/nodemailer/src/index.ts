import 'server-only';

import { z } from 'zod';

import { Mailer, MailerSchema } from '@kit/mailers-shared';

import { getSMTPConfiguration } from './smtp-configuration';

type Config = z.infer<typeof MailerSchema>;

export function createNodemailerService() {
  return new Nodemailer();
}

/**
 * A class representing a mailer using Nodemailer library.
 * @implements {Mailer}
 */
class Nodemailer implements Mailer {
  async sendEmail(config: Config) {
    const { createTransport } = await import('nodemailer');
    const transporter = createTransport(getSMTPConfiguration());

    // Nodemailer needs an explicit encoding to know `content` is base64 —
    // otherwise it treats the string as literal attachment text.
    const attachments = config.attachments?.map((attachment) => ({
      filename: attachment.filename,
      content: attachment.content,
      encoding: 'base64' as const,
      contentType: attachment.contentType,
    }));

    return transporter.sendMail({
      ...config,
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    });
  }
}
