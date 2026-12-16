/**
 * Container Details Grid Component
 *
 * Displays container information extracted from freight invoices in a structured table format.
 * Shows container number, seal number, and container type/size for each container.
 *
 * Features:
 * - Table layout for structured display
 * - Container count badge in header
 * - Package icon for visual identification
 * - Responsive design (stacks on mobile)
 * - Empty state handling
 * - Null-safe field rendering
 *
 * Phase 50-07 Task 6: Wrapped in EditableSectionWrapper. Saves via
 * updateInvoiceContainerAction (extracted_data.containers[] JSONB section).
 * Add / Edit / Delete supported in edit mode.
 *
 * @component
 */

'use client';

import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Package, Plus, Trash2 } from 'lucide-react';

import type { ContainerDetail } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { updateInvoiceContainerAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface ContainerDetailsGridProps {
  /** Array of container details */
  containers?: ContainerDetail[] | null;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceContainerAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceContainerAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

interface EditableContainer extends ContainerDetail {
  _localKey: string;
}

/**
 * ContainerDetailsGrid Component
 *
 * Renders container information in a table with container number, seal,
 * and type/size columns. In edit mode, each row becomes editable with a
 * delete trash icon; an Add button at the bottom appends a new row.
 */
export function ContainerDetailsGrid({
  containers,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: ContainerDetailsGridProps) {
  const { t } = useTranslation('invoices');
  const reactId = useId();

  // Handle null/undefined gracefully
  const validContainers = containers && Array.isArray(containers) ? containers : [];

  // Don't render if nothing to show AND not editable
  if (validContainers.length === 0 && !canEdit) {
    return null;
  }

  /**
   * Format container type and size for display
   * Combines container_type and container_size if both available
   */
  const formatContainerType = (container: ContainerDetail): string => {
    const type = container.container_type || '';
    const size = container.container_size || '';

    if (type && size) {
      // If type already includes size, don't duplicate
      if (type.includes(size)) {
        return type;
      }
      return `${type} (${size}ft)`;
    }

    if (type) return type;
    if (size) return `${size}ft`;

    return 'N/A';
  };

  // Seed values with stable local keys for the editor
  const initialValues: { containers: EditableContainer[] } = {
    containers: validContainers.map((c, i) => ({
      ...c,
      _localKey: `${reactId}-existing-${i}`,
    })),
  };

  return (
    <Card className="border-0 shadow-sm bg-white dark:bg-slate-900/50 backdrop-blur-sm dark:border dark:border-slate-800">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg dark:text-slate-100">
          <Package className="h-5 w-5 text-purple-600 dark:text-purple-400" />
          <span className="flex items-center">
            Container Details
            {correctedFields['containers'] && (
              <CorrectedFieldBadge
                fieldName="containers"
                userEmail={correctedFields['containers']!.userEmail}
                timestamp={correctedFields['containers']!.timestamp}
              />
            )}
          </span>
          {validContainers.length > 0 && (
            <Badge variant="secondary" className="ml-2">
              {validContainers.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="container-details"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error(
                'Missing accountSlug/invoiceId for container edit',
              );
            }
            // Strip local marker before sending
            const payloadContainers = values.containers.map((c) => ({
              container_number: c.container_number ?? null,
              seal_number: c.seal_number ?? null,
              container_type: c.container_type ?? null,
              container_size: c.container_size ?? null,
            }));
            await toast.promise(
              updateInvoiceContainerAction({
                invoiceId,
                accountSlug,
                containers: payloadContainers,
              }),
              {
                loading: t('editSection.container.saving'),
                success: t('editSection.container.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={() => (
            <>
              {validContainers.length === 0 ? (
                // Empty State
                <div className="text-center py-6 text-muted-foreground dark:text-slate-400">
                  <Package className="h-10 w-10 mx-auto mb-3 opacity-50 dark:text-slate-600" />
                  <p className="text-sm">No container details found</p>
                  <p className="text-xs mt-1">
                    Container information will be extracted from the invoice if
                    available
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent dark:hover:bg-transparent border-slate-200 dark:border-slate-700">
                        <TableHead className="font-semibold text-slate-700 dark:text-slate-300">
                          Container Number
                        </TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-slate-300">
                          Seal Number
                        </TableHead>
                        <TableHead className="font-semibold text-slate-700 dark:text-slate-300">
                          Type/Size
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {validContainers.map((container, index) => (
                        <TableRow
                          key={`${container.container_number}-${index}`}
                          className="border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          data-test={`container-row-${index}`}
                        >
                          <TableCell className="font-mono text-sm dark:text-slate-300">
                            <div className="flex items-center gap-2">
                              <Package className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                              <span>{container.container_number || 'N/A'}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-sm text-slate-600 dark:text-slate-400">
                            {container.seal_number || 'N/A'}
                          </TableCell>
                          <TableCell className="text-sm dark:text-slate-300">
                            <Badge
                              variant="outline"
                              className="border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300"
                            >
                              {formatContainerType(container)}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {/* Summary footer for multiple containers */}
              {validContainers.length > 1 && (
                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
                  <p className="text-sm text-slate-600 dark:text-slate-400 text-center">
                    Total: {validContainers.length} container
                    {validContainers.length !== 1 ? 's' : ''}
                  </p>
                </div>
              )}
            </>
          )}
          renderEdit={(values, setValues) => (
            <div className="space-y-3">
              {values.containers.map((container, index) => (
                <div
                  key={container._localKey}
                  className="grid grid-cols-1 md:grid-cols-5 gap-2 items-end p-3 border border-slate-200 dark:border-slate-700 rounded-lg"
                  data-test={`container-edit-row-${index}`}
                >
                  <div>
                    <Label
                      htmlFor={`container-${index}-number`}
                      className="text-xs text-muted-foreground"
                    >
                      Container Number
                    </Label>
                    <Input
                      id={`container-${index}-number`}
                      value={container.container_number ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.containers];
                          updated[index] = {
                            ...updated[index]!,
                            container_number: e.target.value,
                          };
                          return { containers: updated };
                        })
                      }
                      data-test={`container-edit-${index}-number`}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`container-${index}-seal`}
                      className="text-xs text-muted-foreground"
                    >
                      Seal Number
                    </Label>
                    <Input
                      id={`container-${index}-seal`}
                      value={container.seal_number ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.containers];
                          updated[index] = {
                            ...updated[index]!,
                            seal_number: e.target.value,
                          };
                          return { containers: updated };
                        })
                      }
                      data-test={`container-edit-${index}-seal`}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`container-${index}-type`}
                      className="text-xs text-muted-foreground"
                    >
                      Type
                    </Label>
                    <Input
                      id={`container-${index}-type`}
                      value={container.container_type ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.containers];
                          updated[index] = {
                            ...updated[index]!,
                            container_type: e.target.value,
                          };
                          return { containers: updated };
                        })
                      }
                      data-test={`container-edit-${index}-type`}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`container-${index}-size`}
                      className="text-xs text-muted-foreground"
                    >
                      Size
                    </Label>
                    <Input
                      id={`container-${index}-size`}
                      value={container.container_size ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.containers];
                          updated[index] = {
                            ...updated[index]!,
                            container_size: e.target.value,
                          };
                          return { containers: updated };
                        })
                      }
                      data-test={`container-edit-${index}-size`}
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setValues((p) => ({
                          containers: p.containers.filter(
                            (_, i) => i !== index,
                          ),
                        }))
                      }
                      aria-label={t('lineItems.deleteRow')}
                      data-test={`container-edit-${index}-delete`}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setValues((p) => ({
                    containers: [
                      ...p.containers,
                      {
                        _localKey: `${reactId}-new-${Date.now()}-${p.containers.length}`,
                        container_number: '',
                        seal_number: '',
                        container_type: '',
                        container_size: '',
                      },
                    ],
                  }))
                }
                data-test="container-edit-add"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Container
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
