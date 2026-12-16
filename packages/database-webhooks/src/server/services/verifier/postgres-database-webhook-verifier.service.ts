import { timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

import { DatabaseWebhookVerifierService } from './database-webhook-verifier.service';

const webhooksSecret = z
  .string({
    description: `The secret used to verify the webhook signature`,
    required_error: `Provide the variable SUPABASE_DB_WEBHOOK_SECRET. This is used to authenticate the webhook event from Supabase.`,
  })
  .min(1)
  .parse(process.env.SUPABASE_DB_WEBHOOK_SECRET);

export function createDatabaseWebhookVerifierService() {
  return new PostgresDatabaseWebhookVerifierService();
}

class PostgresDatabaseWebhookVerifierService implements DatabaseWebhookVerifierService {
  verifySignatureOrThrow(header: string) {
    // Constant time, so the comparison does not reveal how much of the secret a caller guessed (TRZ-360).
    const provided = Buffer.from(header ?? '');
    const expected = Buffer.from(webhooksSecret);

    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new Error('Invalid signature');
    }

    return Promise.resolve(true);
  }
}
