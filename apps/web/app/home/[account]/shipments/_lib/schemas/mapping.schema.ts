import { z } from 'zod';

export const ResolvePoMappingSchema = z.object({
  accountId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  purchaseOrderId: z.string().uuid(),
});

export type ResolvePoMappingInput = z.infer<typeof ResolvePoMappingSchema>;
