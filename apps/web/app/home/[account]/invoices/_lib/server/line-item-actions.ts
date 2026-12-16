'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';

// ============================================
// SCHEMAS
// ============================================

const UpdateLineItemSchema = z.object({
  invoiceId: z.string().uuid(),
  accountSlug: z.string().min(1),
  lineItemIndex: z.number().int().min(0),
  // Canonical charge code string written by Gemini extraction and read by
  // the rate-validation engine (e.g. "302000"). When the user selects a
  // charge code from the edit dropdown, the numeric code goes here.
  chargeCode: z.string().nullable().optional(),
  // Legacy alias kept for backward compatibility with callers that still
  // pass activityCode. Server-side, chargeCode takes precedence; if only
  // activityCode is set the action mirrors it into chargeCode too.
  activityCode: z.string().nullable().optional(),
  description: z.string().min(1).max(500),
  quantity: z.number().min(0),
  rate: z.number().min(0),
  amount: z.number().min(0),
  unitOfMeasurement: z.string().nullable().optional(),
});

const GetLineItemTasksSchema = z.object({
  invoiceId: z.string().uuid(),
  lineItemId: z.string().uuid().nullable().optional(),
  lineItemIndex: z.number().int().min(0).nullable().optional(),
});

const GetActivitiesSchema = z.object({
  accountId: z.string().uuid(),
});

const GetUnitsOfMeasurementSchema = z.object({});

// ============================================
// UPDATE EXTRACTED LINE ITEM ACTION
// ============================================

/**
 * @name updateExtractedLineItemAction
 * @description Server action to update a line item in the extracted_data JSONB field
 * Also updates the invoice_line_items table if a linked row exists (triggers task auto-completion)
 */
export const updateExtractedLineItemAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Get the invoice with its extracted_data and vendor_account_id
    const { data: invoice, error: invoiceError } = await client
      .from('invoices')
      .select('id, account_id, extracted_data, currency_id, invoice_number, vendor_account_id')
      .eq('id', data.invoiceId)
      .single();

    if (invoiceError || !invoice) {
      console.error('Failed to get invoice:', invoiceError);
      throw new Error('Invoice not found');
    }

    // Check if user has permission to edit
    const { data: hasProcessPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: invoice.account_id,
      permission_name: 'invoices.process',
    });

    // Also check if user has an assigned task on this invoice
    const { data: hasAssignedTask } = await client
      .from('invoice_comments')
      .select('id')
      .eq('invoice_id', data.invoiceId)
      .eq('is_action_item', true)
      .or(`assignee_user_id.eq.${user.id}`)
      .in('task_status', ['open', 'in_progress'])
      .limit(1);

    if (!hasProcessPermission && (!hasAssignedTask || hasAssignedTask.length === 0)) {
      throw new Error('You do not have permission to edit this line item');
    }

    // Parse the extracted_data
    const extractedData = invoice.extracted_data as {
      line_items?: Array<{
        description: string;
        quantity: number;
        rate: number;
        amount: number;
        currency_code?: string | null;
        tax_info?: {
          tax_rate?: number | null;
          tax_category?: string | null;
          gst_amount?: number | null;
        } | null;
        // Canonical field written by Gemini extraction and read by the
        // rate-validation engine. May coexist with the legacy
        // `activity_code` alias on older rows.
        charge_code?: string | null;
        activity_code?: string | null;
        unit_of_measurement?: string | null;
      }>;
    } | null;

    if (!extractedData || !extractedData.line_items) {
      throw new Error('Invoice has no extracted line items');
    }

    if (data.lineItemIndex >= extractedData.line_items.length) {
      throw new Error('Line item index out of bounds');
    }

    // Store old values for audit
    const oldLineItem = { ...extractedData.line_items[data.lineItemIndex] };

    // Resolve charge code from either input field. chargeCode wins; older
    // callers may still pass activityCode. The validation engine reads
    // `charge_code` from extracted_data, so persisting both fields keeps
    // legacy code paths intact while routing the value to where the engine
    // actually looks for it.
    const resolvedChargeCode =
      data.chargeCode ?? data.activityCode ?? null;
    const previousChargeCode =
      ((oldLineItem as Record<string, unknown>).charge_code as
        | string
        | null
        | undefined) ?? oldLineItem.activity_code ?? null;

    // Update the line item in the extracted_data array
    extractedData.line_items[data.lineItemIndex] = {
      ...extractedData.line_items[data.lineItemIndex],
      description: data.description,
      quantity: data.quantity,
      rate: data.rate,
      amount: data.amount,
      // charge_code is the field the rate-validation engine reads
      // (rate-validation.service.ts ExtractedLineItem.charge_code). Writing
      // it here makes manual edits actually feed into validation.
      charge_code: resolvedChargeCode,
      // Mirror to activity_code for back-compat with the existing audit
      // trail + legacy consumers.
      activity_code: resolvedChargeCode ?? extractedData.line_items[data.lineItemIndex]?.activity_code,
      unit_of_measurement: data.unitOfMeasurement ?? extractedData.line_items[data.lineItemIndex]?.unit_of_measurement,
    };

    // Update the invoice's extracted_data
    const { error: updateError } = await client
      .from('invoices')
      .update({
        extracted_data: extractedData,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('id', data.invoiceId);

    if (updateError) {
      console.error('Failed to update invoice extracted_data:', updateError);
      throw new Error('Failed to update line item');
    }

    // Try to update the invoice_line_items table if a linked row exists
    // This will trigger the task auto-completion triggers
    // Schema: invoice_line_items uses 'line_number' not 'row_index'
    const { data: linkedLineItem } = await client
      .from('invoice_line_items')
      .select('id')
      .eq('invoice_id', data.invoiceId)
      .eq('line_number', data.lineItemIndex)
      .single();

    if (linkedLineItem) {
      const lineItemUpdateData: Record<string, unknown> = {
        description: data.description,
        quantity: data.quantity,
        unit_rate: data.rate,
        total_amount: data.amount,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      };

      // Charge code resolution. The validation engine matches via
      // invoice_line_items.charge_code_id (FK to charge_codes), so we look
      // up the row in charge_codes whose `charge_code` (numeric) equals
      // the selected string and set the FK. We also keep populating
      // activity_id for back-compat when the activities table has a row.
      if (resolvedChargeCode && resolvedChargeCode !== previousChargeCode) {
        const numericCode = Number.parseInt(resolvedChargeCode, 10);
        if (!Number.isNaN(numericCode)) {
          const { data: chargeCodeRow } = await client
            .from('charge_codes')
            .select('id')
            .eq('charge_code', numericCode)
            .limit(1)
            .maybeSingle();

          if (chargeCodeRow) {
            lineItemUpdateData.charge_code_id = chargeCodeRow.id;
          }
        }

        // Back-compat: still try to resolve activities for the legacy
        // activity_id column. Empty activities table on QA simply produces
        // no row → no activity_id write, which matches current behavior.
        const { data: activity } = await client
          .from('activities')
          .select('id')
          .eq('activity_name', resolvedChargeCode)
          .or(`account_id.eq.${invoice.account_id},account_id.is.null`)
          .limit(1)
          .maybeSingle();

        if (activity) {
          lineItemUpdateData.activity_id = activity.id;
        }
      }

      await client
        .from('invoice_line_items')
        .update(lineItemUpdateData)
        .eq('id', linkedLineItem.id);
    }

    // Detect which fields changed
    const changedFields: Array<{
      field: string;
      oldValue: string | number | null | undefined;
      newValue: string | number | null | undefined;
    }> = [];

    if (oldLineItem.description !== data.description) {
      changedFields.push({
        field: 'description',
        oldValue: oldLineItem.description,
        newValue: data.description,
      });
    }
    if (oldLineItem.quantity !== data.quantity) {
      changedFields.push({
        field: 'quantity',
        oldValue: oldLineItem.quantity,
        newValue: data.quantity,
      });
    }
    if (oldLineItem.rate !== data.rate) {
      changedFields.push({
        field: 'rate',
        oldValue: oldLineItem.rate,
        newValue: data.rate,
      });
    }
    if (oldLineItem.amount !== data.amount) {
      changedFields.push({
        field: 'amount',
        oldValue: oldLineItem.amount,
        newValue: data.amount,
      });
    }
    if (previousChargeCode !== resolvedChargeCode) {
      changedFields.push({
        field: 'charge_code',
        oldValue: previousChargeCode,
        newValue: resolvedChargeCode,
      });
    }
    if (oldLineItem.unit_of_measurement !== data.unitOfMeasurement) {
      changedFields.push({
        field: 'unit_of_measurement',
        oldValue: oldLineItem.unit_of_measurement,
        newValue: data.unitOfMeasurement,
      });
    }

    // Add audit trail entry with old/new format for trigger compatibility
    await client.from('invoice_audit_trail').insert({
      invoice_id: data.invoiceId,
      table_name: 'extracted_line_items',
      record_id: data.invoiceId,
      action: 'UPDATE',
      changed_data: {
        old: {
          line_number: data.lineItemIndex,
          description: oldLineItem.description,
          quantity: oldLineItem.quantity,
          rate: oldLineItem.rate,
          amount: oldLineItem.amount,
          charge_code: previousChargeCode,
          unit_of_measurement: oldLineItem.unit_of_measurement,
        },
        new: {
          line_number: data.lineItemIndex,
          description: data.description,
          quantity: data.quantity,
          rate: data.rate,
          amount: data.amount,
          charge_code: resolvedChargeCode,
          unit_of_measurement: data.unitOfMeasurement,
        },
      },
      user_id: user.id,
    });

    // ============================================
    // AUTO-CREATE TASK FOR VENDOR NOTIFICATION
    // ============================================
    // Create a task for the vendor when line items are edited
    // Only if vendor_account_id is set (vendor has been matched)
    if (invoice.vendor_account_id && changedFields.length > 0) {
      try {
        // Ensure default task categories exist for this account
        await client.rpc('ensure_default_task_categories', {
          p_account_id: invoice.account_id,
        });

        // Get "Clarification needed" category
        const { data: taskCategory } = await client
          .from('task_categories')
          .select('id')
          .eq('account_id', invoice.account_id)
          .eq('name', 'Clarification needed')
          .single();

        // Build the task content with change details
        const changeDescriptions = changedFields.map((change) => {
          const oldVal = change.oldValue ?? 'none';
          const newVal = change.newValue ?? 'none';
          return `${change.field}: ${oldVal} → ${newVal}`;
        });

        const taskContent = `Line item #${data.lineItemIndex + 1} updated on invoice ${invoice.invoice_number || data.invoiceId}:\n${changeDescriptions.join('\n')}`;

        // Create the task assigned to the vendor account
        const lineItemIdForTask = linkedLineItem?.id ?? null;
        await client.from('invoice_comments').insert({
          invoice_id: data.invoiceId,
          content: taskContent,
          comment_type: 'task',
          is_action_item: true,
          task_status: 'open',
          assignee_account_id: invoice.vendor_account_id,
          task_category_id: taskCategory?.id ?? null,
          line_item_id: lineItemIdForTask,
          created_by: user.id,
        });
      } catch (taskError) {
        // Log but don't fail the main operation if task creation fails
        console.error('Failed to create vendor notification task:', taskError);
      }
    }

    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);

    return {
      success: true,
      data: extractedData.line_items[data.lineItemIndex],
    };
  },
  {
    schema: UpdateLineItemSchema,
    auth: true,
  }
);

// ============================================
// GET LINE ITEM TASKS ACTION
// ============================================

/**
 * @name getLineItemTasksAction
 * @description Get open/in_progress tasks associated with a specific line item
 */
export const getLineItemTasksAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    // Build the query - tasks can be linked by line_item_id or potentially by line_item_index
    let query = client
      .from('invoice_comments')
      .select(`
        id,
        content,
        task_status,
        task_category:task_categories(id, name),
        assignee_user_id,
        assignee_account_id
      `)
      .eq('invoice_id', data.invoiceId)
      .eq('is_action_item', true)
      .in('task_status', ['open', 'in_progress']);

    // Filter by line_item_id if provided
    if (data.lineItemId) {
      query = query.eq('line_item_id', data.lineItemId);
    }

    const { data: tasks, error } = await query;

    if (error) {
      console.error('Failed to get line item tasks:', error);
      throw new Error('Failed to get line item tasks');
    }

    return {
      success: true,
      data: tasks || [],
    };
  },
  {
    schema: GetLineItemTasksSchema,
    auth: true,
  }
);

// ============================================
// GET ALL TASKS BY LINE ITEM INDEX ACTION
// ============================================

/**
 * @name getAllLineItemTasksAction
 * @description Get all open/in_progress tasks for an invoice, grouped by line item
 */
export const getAllLineItemTasksAction = enhanceAction(
  async function (data: { invoiceId: string }) {
    const client = getSupabaseServerClient();

    // Get all invoice_line_items with their tasks
    // Schema: invoice_line_items uses 'line_number' not 'row_index'
    const { data: lineItems, error: lineItemsError } = await client
      .from('invoice_line_items')
      .select('id, line_number')
      .eq('invoice_id', data.invoiceId);

    if (lineItemsError) {
      console.error('Failed to get line items:', lineItemsError);
    }

    // Get all tasks for this invoice that are linked to line items
    const { data: tasks, error: tasksError } = await client
      .from('invoice_comments')
      .select(`
        id,
        content,
        task_status,
        line_item_id,
        task_category:task_categories(id, name)
      `)
      .eq('invoice_id', data.invoiceId)
      .eq('is_action_item', true)
      .in('task_status', ['open', 'in_progress'])
      .not('line_item_id', 'is', null);

    if (tasksError) {
      console.error('Failed to get tasks:', tasksError);
      throw new Error('Failed to get tasks');
    }

    // Map tasks to line item indices
    const tasksByIndex: Record<number, Array<{
      id: string;
      content: string;
      task_status: string;
      task_category: { id: string; name: string } | null;
    }>> = {};

    const lineItemIdToIndex = (lineItems || []).reduce((acc, li) => {
      acc[li.id] = li.line_number;
      return acc;
    }, {} as Record<string, number>);

    (tasks || []).forEach((task) => {
      if (task.line_item_id && lineItemIdToIndex[task.line_item_id] !== undefined) {
        const index = lineItemIdToIndex[task.line_item_id]!;
        if (!tasksByIndex[index]) {
          tasksByIndex[index] = [];
        }
        tasksByIndex[index]!.push({
          id: task.id,
          content: task.content || '',
          task_status: task.task_status || 'open',
          task_category: task.task_category as { id: string; name: string } | null,
        });
      }
    });

    return {
      success: true,
      data: tasksByIndex,
    };
  },
  {
    schema: z.object({ invoiceId: z.string().uuid() }),
    auth: true,
  }
);

// ============================================
// GET CHARGE CODES FOR ACCOUNT ACTION
// ============================================

/**
 * @name getChargeCodesForAccountAction
 * @description Returns the global `charge_codes` table (488 rows in QA at
 * time of writing). This is the canonical source the rate-validation
 * engine matches against — the dropdown in the invoice line-item edit
 * form sources from this so manual charge-code assignments actually feed
 * into validation. Previously the dropdown sourced from `activities`,
 * which was empty on QA and produced a name string the engine doesn't
 * read.
 *
 * Returned shape matches what the dropdown needs: `id`, `charge_code`
 * (numeric like 302000), `charge_name` (human-readable), `description`.
 * The UI saves `charge_code` (as string) to extracted_data.line_items[].charge_code.
 */
export const getChargeCodesForAccountAction = enhanceAction(
  async function () {
    const client = getSupabaseServerClient();

    const { data: chargeCodes, error } = await client
      .from('charge_codes')
      .select('id, charge_code, charge_name, description')
      .order('charge_code', { ascending: true });

    if (error) {
      console.error('Failed to get charge codes:', error);
      throw new Error('Failed to get charge codes');
    }

    return {
      success: true,
      data: chargeCodes || [],
    };
  },
  {
    schema: z.object({}),
    auth: true,
  }
);

// ============================================
// GET ACTIVITIES FOR ACCOUNT ACTION (LEGACY)
// ============================================

/**
 * @name getActivitiesForAccountAction
 * @description Legacy. Returns rows from the (mostly-empty) `activities`
 * table. Kept for callers that still reference it, but new code should
 * call `getChargeCodesForAccountAction` instead — the validation engine
 * reads `extracted_data.line_items[].charge_code` which only the
 * charge-codes path populates.
 */
export const getActivitiesForAccountAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    // Get activities for the account plus global activities
    // Schema: activities(id, account_id, activity_name, description, category, sub_category, rate)
    const { data: activities, error } = await client
      .from('activities')
      .select('id, activity_name, description')
      .or(`account_id.eq.${data.accountId},account_id.is.null`)
      .order('activity_name', { ascending: true });

    if (error) {
      console.error('Failed to get activities:', error);
      throw new Error('Failed to get activities');
    }

    return {
      success: true,
      data: activities || [],
    };
  },
  {
    schema: GetActivitiesSchema,
    auth: true,
  }
);

// ============================================
// GET UNITS OF MEASUREMENT ACTION
// ============================================

/**
 * @name getUnitsOfMeasurementAction
 * @description Get all units of measurement
 */
export const getUnitsOfMeasurementAction = enhanceAction(
  async function () {
    const client = getSupabaseServerClient();

    // Schema: units_of_measurement(id, uom_code, uom_name, description, uom_type, is_active)
    const { data: units, error } = await client
      .from('units_of_measurement')
      .select('id, uom_code, uom_name, description')
      .eq('is_active', true)
      .order('uom_code', { ascending: true });

    if (error) {
      console.error('Failed to get units of measurement:', error);
      throw new Error('Failed to get units of measurement');
    }

    return {
      success: true,
      data: units || [],
    };
  },
  {
    schema: GetUnitsOfMeasurementSchema,
    auth: true,
  }
);

// ============================================
// CHECK LINE ITEM EDIT PERMISSION ACTION
// ============================================

const CheckEditPermissionSchema = z.object({
  invoiceId: z.string().uuid(),
});

/**
 * @name checkLineItemEditPermissionAction
 * @description Check if the current user can edit line items on this invoice
 */
export const checkLineItemEditPermissionAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Get the invoice to check account
    const { data: invoice, error: invoiceError } = await client
      .from('invoices')
      .select('account_id')
      .eq('id', data.invoiceId)
      .single();

    if (invoiceError || !invoice) {
      return { success: true, data: { canEdit: false } };
    }

    // Check if user has invoices.process permission
    const { data: hasProcessPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: invoice.account_id,
      permission_name: 'invoices.process',
    });

    if (hasProcessPermission) {
      return { success: true, data: { canEdit: true, reason: 'process_permission' } };
    }

    // Check if user has an assigned task on this invoice
    const { data: assignedTasks } = await client
      .from('invoice_comments')
      .select('id')
      .eq('invoice_id', data.invoiceId)
      .eq('is_action_item', true)
      .eq('assignee_user_id', user.id)
      .in('task_status', ['open', 'in_progress'])
      .limit(1);

    if (assignedTasks && assignedTasks.length > 0) {
      return { success: true, data: { canEdit: true, reason: 'assigned_task' } };
    }

    // Check if user's account has an assigned task
    const { data: userMemberships } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('user_id', user.id);

    const memberAccountIds = (userMemberships || []).map((m) => m.account_id);

    if (memberAccountIds.length > 0) {
      const { data: accountAssignedTasks } = await client
        .from('invoice_comments')
        .select('id')
        .eq('invoice_id', data.invoiceId)
        .eq('is_action_item', true)
        .in('assignee_account_id', memberAccountIds)
        .in('task_status', ['open', 'in_progress'])
        .limit(1);

      if (accountAssignedTasks && accountAssignedTasks.length > 0) {
        return { success: true, data: { canEdit: true, reason: 'account_assigned_task' } };
      }
    }

    return { success: true, data: { canEdit: false } };
  },
  {
    schema: CheckEditPermissionSchema,
    auth: true,
  }
);
