'use server';

import 'server-only';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { assertAccountAccess } from '~/lib/server/assert-access';

import {
  ConfirmImportSchema,
  DownloadTemplateSchema,
  ParseUploadSchema,
  confirmShipmentImport,
  downloadTemplate,
  parseShipmentTemplate,
} from './shipment-upload-core';

// ----------------------------------------------------------------
// Thin 'use server' wrappers around the shared shipment-upload core.
//
// The parse/confirm logic lives in ./shipment-upload-core.ts so it can be
// reused by the email-ingestion processor (which runs without a user session).
// These wrappers add request authentication + Zod validation for the UI and
// pass the RLS-scoped server client into the core.
// ----------------------------------------------------------------

export const downloadTemplateAction = enhanceAction(
  async function (data) {
    return downloadTemplate(getSupabaseServerClient(), data.accountId);
  },
  {
    auth: true,
    schema: DownloadTemplateSchema,
  },
);

export const parseUploadTemplate = enhanceAction(
  async function (data) {
    return parseShipmentTemplate(getSupabaseServerClient(), data);
  },
  {
    auth: true,
    schema: ParseUploadSchema,
  },
);

export const confirmTemplateImport = enhanceAction(
  async function (data, user) {
    // TRZ-314: a role on the account before the import's notification is written with the service-role client. The
    // check sits here, not in confirmShipmentImport, because the email processor calls that too.
    await assertAccountAccess(data.accountId);

    return confirmShipmentImport(getSupabaseServerClient(), user, data);
  },
  {
    auth: true,
    schema: ConfirmImportSchema,
  },
);
