/**
 * Route Timeline Card Component
 *
 * Displays route information including:
 * - Origin and destination ports with location codes
 * - Departure and arrival dates
 * - Service scope (DOOR_TO_DOOR, PORT_TO_PORT, etc.)
 * - Visual timeline progression
 *
 * Task Group 5.3 - Voyage and Route Information Components
 *
 * Phase 50-07 Task 5: Wrapped in EditableSectionWrapper. Saves via
 * updateInvoiceRouteAction (extracted_data.route_information JSONB
 * section). The schema models a single route record (not a list of
 * segments) — see UpdateInvoiceRouteSchema.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { MapPin, Calendar, ArrowRight } from 'lucide-react';

import type { RouteInformation } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { formatDate } from '~/lib/utils/date-format';
import { updateInvoiceRouteAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface RouteTimelineCardProps {
  routeInfo: RouteInformation | null | undefined;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceRouteAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceRouteAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

interface RouteEditValues {
  origin_port: string;
  origin_location_code: string;
  destination_port: string;
  destination_location_code: string;
  departure_date: string;
  arrival_date: string;
  service_scope: string;
}

/**
 * RouteTimelineCard Component
 *
 * Renders route timeline with origin, destination, and dates.
 * Includes visual timeline showing departure → transit → arrival.
 * Shows service scope badge and formats dates.
 *
 * @param routeInfo - Route information from extracted data
 */
export function RouteTimelineCard({
  routeInfo,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: RouteTimelineCardProps) {
  const { t } = useTranslation('invoices');

  // All hooks must run on every render in the same order (react-hooks/rules-of-hooks).
  // Compute everything that involves hooks BEFORE any early returns below.

  const safeRoute: RouteInformation = routeInfo ?? {
    origin_port: null,
    origin_location_code: null,
    destination_port: null,
    destination_location_code: null,
    departure_date: null,
    arrival_date: null,
    service_scope: null,
  };

  // Calculate transit duration in days if both dates are provided.
  const transitDuration = React.useMemo(() => {
    if (!safeRoute.departure_date || !safeRoute.arrival_date) {
      return null;
    }

    const departure = new Date(safeRoute.departure_date);
    const arrival = new Date(safeRoute.arrival_date);
    const diffMs = arrival.getTime() - departure.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

    return diffDays > 0 ? diffDays : null;
  }, [safeRoute.departure_date, safeRoute.arrival_date]);

  // Don't render if no route info provided AND edit mode unavailable
  if (!routeInfo && !canEdit) {
    return null;
  }

  // Check if any route data exists
  const hasData =
    safeRoute.origin_port ||
    safeRoute.destination_port ||
    safeRoute.origin_location_code ||
    safeRoute.destination_location_code;

  // Don't render if all location fields are null AND not editable
  if (!hasData && !canEdit) {
    return null;
  }

  const initialValues: RouteEditValues = {
    origin_port: safeRoute.origin_port ?? '',
    origin_location_code: safeRoute.origin_location_code ?? '',
    destination_port: safeRoute.destination_port ?? '',
    destination_location_code: safeRoute.destination_location_code ?? '',
    departure_date: safeRoute.departure_date ?? '',
    arrival_date: safeRoute.arrival_date ?? '',
    service_scope: safeRoute.service_scope ?? '',
  };

  return (
    <Card className="border-0 shadow-sm bg-white dark:bg-slate-900/50 backdrop-blur-sm dark:border dark:border-slate-800">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg dark:text-slate-100">
            <MapPin className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <span className="flex items-center">
              Route Timeline
              {correctedFields['route_information'] && (
                <CorrectedFieldBadge
                  fieldName="route_information"
                  userEmail={correctedFields['route_information']!.userEmail}
                  timestamp={correctedFields['route_information']!.timestamp}
                />
              )}
            </span>
          </CardTitle>
          {safeRoute.service_scope && (
            <Badge
              variant="outline"
              className="text-sm dark:border-slate-600 dark:text-slate-300"
            >
              {safeRoute.service_scope.replace(/_/g, ' ')}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="route-timeline"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error('Missing accountSlug/invoiceId for route edit');
            }
            await toast.promise(
              updateInvoiceRouteAction({
                invoiceId,
                accountSlug,
                origin_port: values.origin_port || null,
                origin_location_code: values.origin_location_code || null,
                destination_port: values.destination_port || null,
                destination_location_code:
                  values.destination_location_code || null,
                departure_date: values.departure_date || null,
                arrival_date: values.arrival_date || null,
                service_scope: values.service_scope || null,
              }),
              {
                loading: t('editSection.route.saving'),
                success: t('editSection.route.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={(values) => (
            <div className="space-y-3">
              {/* Origin Row */}
              <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                <div className="p-2 bg-green-100 dark:bg-green-900/50 rounded-lg shrink-0">
                  <MapPin className="h-4 w-4 text-green-600 dark:text-green-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Origin
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                    <span>{values.origin_port || 'N/A'}</span>
                    {correctedFields['origin_port'] && (
                      <CorrectedFieldBadge
                        fieldName="origin_port"
                        userEmail={correctedFields['origin_port']!.userEmail}
                        timestamp={correctedFields['origin_port']!.timestamp}
                      />
                    )}
                  </p>
                  {values.origin_location_code && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center">
                      <span>{values.origin_location_code}</span>
                      {correctedFields['origin_location_code'] && (
                        <CorrectedFieldBadge
                          fieldName="origin_location_code"
                          userEmail={correctedFields['origin_location_code']!.userEmail}
                          timestamp={correctedFields['origin_location_code']!.timestamp}
                        />
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* Departure Date Row */}
              {values.departure_date && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg shrink-0">
                    <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Departure
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center">
                      <span>{formatDate(values.departure_date)}</span>
                      {correctedFields['departure_date'] && (
                        <CorrectedFieldBadge
                          fieldName="departure_date"
                          userEmail={correctedFields['departure_date']!.userEmail}
                          timestamp={correctedFields['departure_date']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Transit Duration Row */}
              {transitDuration !== null && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-purple-100 dark:bg-purple-900/50 rounded-lg shrink-0">
                    <ArrowRight className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Transit Time
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {transitDuration}{' '}
                      {transitDuration === 1 ? 'day' : 'days'}
                    </p>
                  </div>
                </div>
              )}

              {/* Arrival Date Row */}
              {values.arrival_date && (
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-lg shrink-0">
                    <Calendar className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Arrival
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center">
                      <span>{formatDate(values.arrival_date)}</span>
                      {correctedFields['arrival_date'] && (
                        <CorrectedFieldBadge
                          fieldName="arrival_date"
                          userEmail={correctedFields['arrival_date']!.userEmail}
                          timestamp={correctedFields['arrival_date']!.timestamp}
                        />
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Destination Row */}
              <div className="flex items-center gap-3">
                <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-lg shrink-0">
                  <MapPin className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Destination
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center">
                    <span>{values.destination_port || 'N/A'}</span>
                    {correctedFields['destination_port'] && (
                      <CorrectedFieldBadge
                        fieldName="destination_port"
                        userEmail={correctedFields['destination_port']!.userEmail}
                        timestamp={correctedFields['destination_port']!.timestamp}
                      />
                    )}
                  </p>
                  {values.destination_location_code && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center">
                      <span>{values.destination_location_code}</span>
                      {correctedFields['destination_location_code'] && (
                        <CorrectedFieldBadge
                          fieldName="destination_location_code"
                          userEmail={correctedFields['destination_location_code']!.userEmail}
                          timestamp={correctedFields['destination_location_code']!.timestamp}
                        />
                      )}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
          renderEdit={(values, setValues) => (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label
                  htmlFor="route-timeline-origin_port"
                  className="text-xs text-muted-foreground"
                >
                  Origin Port
                </Label>
                <Input
                  id="route-timeline-origin_port"
                  value={values.origin_port}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      origin_port: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-origin-port"
                />
              </div>
              <div>
                <Label
                  htmlFor="route-timeline-origin_location_code"
                  className="text-xs text-muted-foreground"
                >
                  Origin Code
                </Label>
                <Input
                  id="route-timeline-origin_location_code"
                  value={values.origin_location_code}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      origin_location_code: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-origin-code"
                />
              </div>
              <div>
                <Label
                  htmlFor="route-timeline-destination_port"
                  className="text-xs text-muted-foreground"
                >
                  Destination Port
                </Label>
                <Input
                  id="route-timeline-destination_port"
                  value={values.destination_port}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      destination_port: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-destination-port"
                />
              </div>
              <div>
                <Label
                  htmlFor="route-timeline-destination_location_code"
                  className="text-xs text-muted-foreground"
                >
                  Destination Code
                </Label>
                <Input
                  id="route-timeline-destination_location_code"
                  value={values.destination_location_code}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      destination_location_code: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-destination-code"
                />
              </div>
              <div>
                <Label
                  htmlFor="route-timeline-departure_date"
                  className="text-xs text-muted-foreground"
                >
                  Departure Date
                </Label>
                <Input
                  id="route-timeline-departure_date"
                  type="date"
                  value={values.departure_date}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      departure_date: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-departure-date"
                />
              </div>
              <div>
                <Label
                  htmlFor="route-timeline-arrival_date"
                  className="text-xs text-muted-foreground"
                >
                  Arrival Date
                </Label>
                <Input
                  id="route-timeline-arrival_date"
                  type="date"
                  value={values.arrival_date}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      arrival_date: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-arrival-date"
                />
              </div>
              <div className="md:col-span-2">
                <Label
                  htmlFor="route-timeline-service_scope"
                  className="text-xs text-muted-foreground"
                >
                  Service Scope
                </Label>
                <Input
                  id="route-timeline-service_scope"
                  value={values.service_scope}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      service_scope: e.target.value,
                    }))
                  }
                  data-test="route-timeline-edit-service-scope"
                />
              </div>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
