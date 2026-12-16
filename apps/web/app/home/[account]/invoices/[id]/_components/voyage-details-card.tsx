/**
 * Voyage Details Card Component
 *
 * Displays vessel/voyage information including:
 * - Vessel name
 * - Voyage number
 * - HAWB/MAWB (air freight) or HBL/MBL (sea freight)
 *
 * Task Group 5.2 - Voyage and Route Information Components
 *
 * Phase 50-07 Task 2: Wrapped in EditableSectionWrapper. Saves via
 * updateInvoiceVoyageAction (extracted_data.voyage_details JSONB section).
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Ship } from 'lucide-react';

import type { VoyageDetails } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { updateInvoiceVoyageAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface VoyageDetailsCardProps {
  voyageDetails: VoyageDetails | null | undefined;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceVoyageAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceVoyageAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

interface VoyageEditValues {
  vessel_name: string;
  voyage_number: string;
  hawb: string;
  mawb: string;
  hbl: string;
  mbl: string;
}

/**
 * VoyageDetailsCard Component
 *
 * Renders voyage and vessel information in a clean card layout.
 * Handles both air freight (HAWB/MAWB) and sea freight (HBL/MBL).
 * Shows "N/A" for null/missing fields.
 *
 * @param voyageDetails - Voyage information from extracted data
 */
export function VoyageDetailsCard({
  voyageDetails,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: VoyageDetailsCardProps) {
  const { t } = useTranslation('invoices');

  // Don't render if no voyage details provided AND edit mode unavailable
  if (!voyageDetails && !canEdit) {
    return null;
  }

  const safeVoyage: VoyageDetails = voyageDetails ?? {
    vessel_name: null,
    voyage_number: null,
    hawb: null,
    mawb: null,
    hbl: null,
    mbl: null,
  };

  // Check if any voyage data exists
  const hasData =
    safeVoyage.vessel_name ||
    safeVoyage.voyage_number ||
    safeVoyage.hawb ||
    safeVoyage.mawb ||
    safeVoyage.hbl ||
    safeVoyage.mbl;

  // Don't render if all fields are null and not editable
  if (!hasData && !canEdit) {
    return null;
  }

  // Determine if this is air freight (has HAWB/MAWB)
  const isAirFreight = !!(safeVoyage.hawb || safeVoyage.mawb);

  const initialValues: VoyageEditValues = {
    vessel_name: safeVoyage.vessel_name ?? '',
    voyage_number: safeVoyage.voyage_number ?? '',
    hawb: safeVoyage.hawb ?? '',
    mawb: safeVoyage.mawb ?? '',
    hbl: safeVoyage.hbl ?? '',
    mbl: safeVoyage.mbl ?? '',
  };

  return (
    <Card className="border-0 shadow-sm bg-white dark:bg-slate-900/50 backdrop-blur-sm dark:border dark:border-slate-800">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg dark:text-slate-100">
          <Ship className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          Voyage Details
        </CardTitle>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="voyage-details"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error('Missing accountSlug/invoiceId for voyage edit');
            }
            await toast.promise(
              updateInvoiceVoyageAction({
                invoiceId,
                accountSlug,
                vessel_name: values.vessel_name || null,
                voyage_number: values.voyage_number || null,
                hawb: values.hawb || null,
                mawb: values.mawb || null,
                hbl: values.hbl || null,
                mbl: values.mbl || null,
              }),
              {
                loading: t('editSection.voyage.saving'),
                success: t('editSection.voyage.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={(values) => (
            <div className="space-y-3">
              {/* Vessel Name Row */}
              {values.vessel_name && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg shrink-0">
                    <Ship className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {isAirFreight ? 'Flight' : 'Vessel Name'}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                      <span>{values.vessel_name}</span>
                      {correctedFields['vessel_name'] && (
                        <CorrectedFieldBadge
                          fieldName="vessel_name"
                          userEmail={correctedFields['vessel_name']!.userEmail}
                          timestamp={correctedFields['vessel_name']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Voyage Number Row */}
              {values.voyage_number && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-purple-100 dark:bg-purple-900/50 rounded-lg shrink-0">
                    <Ship className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Voyage Number
                    </p>
                    <div className="flex items-center">
                      <Badge
                        variant="outline"
                        className="text-sm font-semibold dark:border-slate-600 dark:text-slate-300"
                      >
                        {values.voyage_number}
                      </Badge>
                      {correctedFields['voyage_number'] && (
                        <CorrectedFieldBadge
                          fieldName="voyage_number"
                          userEmail={correctedFields['voyage_number']!.userEmail}
                          timestamp={correctedFields['voyage_number']!.timestamp}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Air Freight: HAWB */}
              {isAirFreight && values.hawb && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-green-100 dark:bg-green-900/50 rounded-lg shrink-0">
                    <Ship className="h-4 w-4 text-green-600 dark:text-green-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      HAWB
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                      <span>{values.hawb}</span>
                      {correctedFields['hawb'] && (
                        <CorrectedFieldBadge
                          fieldName="hawb"
                          userEmail={correctedFields['hawb']!.userEmail}
                          timestamp={correctedFields['hawb']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Air Freight: MAWB */}
              {isAirFreight && values.mawb && (
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-lg shrink-0">
                    <Ship className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      MAWB
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                      <span>{values.mawb}</span>
                      {correctedFields['mawb'] && (
                        <CorrectedFieldBadge
                          fieldName="mawb"
                          userEmail={correctedFields['mawb']!.userEmail}
                          timestamp={correctedFields['mawb']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Sea Freight: HBL */}
              {!isAirFreight && values.hbl && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-green-100 dark:bg-green-900/50 rounded-lg shrink-0">
                    <Ship className="h-4 w-4 text-green-600 dark:text-green-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      HBL
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                      <span>{values.hbl}</span>
                      {correctedFields['hbl'] && (
                        <CorrectedFieldBadge
                          fieldName="hbl"
                          userEmail={correctedFields['hbl']!.userEmail}
                          timestamp={correctedFields['hbl']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Sea Freight: MBL */}
              {!isAirFreight && values.mbl && (
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-lg shrink-0">
                    <Ship className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      MBL
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                      <span>{values.mbl}</span>
                      {correctedFields['mbl'] && (
                        <CorrectedFieldBadge
                          fieldName="mbl"
                          userEmail={correctedFields['mbl']!.userEmail}
                          timestamp={correctedFields['mbl']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
          renderEdit={(values, setValues) => (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label
                  htmlFor="voyage-details-vessel_name"
                  className="text-xs text-muted-foreground"
                >
                  Vessel / Flight Name
                </Label>
                <Input
                  id="voyage-details-vessel_name"
                  value={values.vessel_name}
                  onChange={(e) =>
                    setValues((p) => ({ ...p, vessel_name: e.target.value }))
                  }
                  data-test="voyage-details-edit-vessel-name"
                />
              </div>
              <div>
                <Label
                  htmlFor="voyage-details-voyage_number"
                  className="text-xs text-muted-foreground"
                >
                  Voyage Number
                </Label>
                <Input
                  id="voyage-details-voyage_number"
                  value={values.voyage_number}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      voyage_number: e.target.value,
                    }))
                  }
                  data-test="voyage-details-edit-voyage-number"
                />
              </div>
              <div>
                <Label
                  htmlFor="voyage-details-hawb"
                  className="text-xs text-muted-foreground"
                >
                  HAWB (Air)
                </Label>
                <Input
                  id="voyage-details-hawb"
                  value={values.hawb}
                  onChange={(e) =>
                    setValues((p) => ({ ...p, hawb: e.target.value }))
                  }
                  data-test="voyage-details-edit-hawb"
                />
              </div>
              <div>
                <Label
                  htmlFor="voyage-details-mawb"
                  className="text-xs text-muted-foreground"
                >
                  MAWB (Air)
                </Label>
                <Input
                  id="voyage-details-mawb"
                  value={values.mawb}
                  onChange={(e) =>
                    setValues((p) => ({ ...p, mawb: e.target.value }))
                  }
                  data-test="voyage-details-edit-mawb"
                />
              </div>
              <div>
                <Label
                  htmlFor="voyage-details-hbl"
                  className="text-xs text-muted-foreground"
                >
                  HBL (Sea)
                </Label>
                <Input
                  id="voyage-details-hbl"
                  value={values.hbl}
                  onChange={(e) =>
                    setValues((p) => ({ ...p, hbl: e.target.value }))
                  }
                  data-test="voyage-details-edit-hbl"
                />
              </div>
              <div>
                <Label
                  htmlFor="voyage-details-mbl"
                  className="text-xs text-muted-foreground"
                >
                  MBL (Sea)
                </Label>
                <Input
                  id="voyage-details-mbl"
                  value={values.mbl}
                  onChange={(e) =>
                    setValues((p) => ({ ...p, mbl: e.target.value }))
                  }
                  data-test="voyage-details-edit-mbl"
                />
              </div>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
