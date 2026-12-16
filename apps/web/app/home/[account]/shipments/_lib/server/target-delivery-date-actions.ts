'use server';

import 'server-only';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  ConfirmTargetDeliveryUploadSchema,
  ParseTargetDeliveryUploadSchema,
  confirmTargetDeliveryUpdate,
  parseTargetDeliveryUpload,
} from './target-delivery-date-upload';

// ----------------------------------------------------------------
// Thin 'use server' wrappers around the target-delivery-date-upload core.
// Mirrors upload-actions.ts: parse/confirm logic stays in a server-only
// (non-'use server') module so it can be unit tested directly; these
// wrappers add request authentication + Zod validation.
// ----------------------------------------------------------------

export const parseTargetDeliveryUploadAction = enhanceAction(
  async function (data) {
    return parseTargetDeliveryUpload(getSupabaseServerClient(), data);
  },
  {
    auth: true,
    schema: ParseTargetDeliveryUploadSchema,
  },
);

export const confirmTargetDeliveryUploadAction = enhanceAction(
  async function (data, user) {
    return confirmTargetDeliveryUpdate(getSupabaseServerClient(), user, data);
  },
  {
    auth: true,
    schema: ConfirmTargetDeliveryUploadSchema,
  },
);
