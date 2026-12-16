import { z } from 'zod';

export const ResendInvitationSchema = z.object({
  invitationId: z.number().positive(),
});
