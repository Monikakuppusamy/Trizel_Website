'use client';

import { useEffect, useState, useTransition } from 'react';
import { Plus } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { Textarea } from '@kit/ui/textarea';
import {
  createShipmentTaskAction,
  createShipmentTaskCategoryAction,
  getShipmentAssignableUsersAction,
  getShipmentTaskCategoriesAction,
  type ShipmentAssignableOption,
  type ShipmentComment,
  type ShipmentCommentScope,
  type ShipmentLinkedPoOption,
  type ShipmentTaskCategory,
} from '../_lib/server/shipment-comment-actions';
import { ShipmentAssigneeSelect } from './shipment-assignee-select';

interface ShipmentTaskCreationFormProps {
  shipmentId: string;
  accountId: string;
  linkedPos: ShipmentLinkedPoOption[];
  onSuccess: (task: ShipmentComment) => void;
  onCancel: () => void;
}

const NEW_CATEGORY_VALUE = '__new__';

export function ShipmentTaskCreationForm({
  shipmentId,
  accountId,
  linkedPos,
  onSuccess,
  onCancel,
}: ShipmentTaskCreationFormProps) {
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [assignableOptions, setAssignableOptions] = useState<ShipmentAssignableOption[]>([]);
  const [categories, setCategories] = useState<ShipmentTaskCategory[]>([]);
  const [isSubmitting, startTransition] = useTransition();

  const [content, setContent] = useState('');
  const [scope, setScope] = useState<ShipmentCommentScope>('shipment');
  const [selectedPoId, setSelectedPoId] = useState<string>(
    linkedPos.length === 1 ? linkedPos[0]!.id : '',
  );
  const [assignee, setAssignee] = useState<{ kind: 'user' | 'account'; id: string } | null>(null);
  const [categoryId, setCategoryId] = useState<string>('');
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [dueDate, setDueDate] = useState('');

  useEffect(() => {
    Promise.all([
      getShipmentAssignableUsersAction({ accountId }),
      getShipmentTaskCategoriesAction({ accountId }),
    ])
      .then(([assignees, taskCategories]) => {
        setAssignableOptions(assignees);
        setCategories(taskCategories);
      })
      .catch(() => {
        // Error silently — form still usable with empty option lists
      })
      .finally(() => setIsLoadingOptions(false));
  }, [accountId]);

  const canUsePoScope = linkedPos.length > 0;

  const handleScopeChange = (next: ShipmentCommentScope) => {
    setScope(next);
    if (next === 'po' && linkedPos.length === 1) {
      setSelectedPoId(linkedPos[0]!.id);
    }
  };

  const handleCategoryChange = (value: string) => {
    if (value === NEW_CATEGORY_VALUE) {
      setIsAddingCategory(true);
      return;
    }
    setCategoryId(value);
  };

  const handleCreateCategory = () => {
    if (!newCategoryName.trim()) return;

    startTransition(async () => {
      try {
        const created = await createShipmentTaskCategoryAction({
          accountId,
          name: newCategoryName.trim(),
        });
        setCategories((prev) => [...prev, created]);
        setCategoryId(created.id);
        setIsAddingCategory(false);
        setNewCategoryName('');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to create category');
      }
    });
  };

  const canSubmit =
    content.trim().length > 0 &&
    Boolean(assignee) &&
    (scope === 'shipment' || Boolean(selectedPoId));

  const handleSubmit = () => {
    if (!canSubmit || !assignee) return;

    startTransition(async () => {
      try {
        const created = await createShipmentTaskAction({
          shipmentId,
          accountId,
          content: content.trim(),
          scope,
          purchaseOrderId: scope === 'po' ? selectedPoId : undefined,
          assigneeUserId: assignee.kind === 'user' ? assignee.id : undefined,
          assigneeAccountId: assignee.kind === 'account' ? assignee.id : undefined,
          taskCategoryId: categoryId || undefined,
          dueDate: dueDate || undefined,
        });
        toast.success('Task created');
        onSuccess(created);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to create task');
      }
    });
  };

  if (isLoadingOptions) {
    return (
      <div className="flex items-center justify-center py-10">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label className="text-xs">Description</Label>
        <Textarea
          placeholder="What needs to be done?"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="min-h-[80px]"
          data-test="task-content-input"
        />
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Scope</Label>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={scope === 'shipment' ? 'default' : 'outline'}
            onClick={() => handleScopeChange('shipment')}
            data-test="task-scope-shipment"
          >
            Shipment
          </Button>
          <Button
            type="button"
            size="sm"
            variant={scope === 'po' ? 'default' : 'outline'}
            onClick={() => handleScopeChange('po')}
            disabled={!canUsePoScope}
            title={
              canUsePoScope
                ? undefined
                : 'Link this shipment to a PO to enable PO-specific tasks'
            }
            data-test="task-scope-po"
          >
            PO specific
          </Button>
        </div>
      </div>

      {scope === 'po' && linkedPos.length > 1 && (
        <div className="space-y-1">
          <Label className="text-xs">Purchase Order</Label>
          <Select value={selectedPoId} onValueChange={setSelectedPoId}>
            <SelectTrigger data-test="task-po-select">
              <SelectValue placeholder="Select a PO" />
            </SelectTrigger>
            <SelectContent>
              {linkedPos.map((po) => (
                <SelectItem key={po.id} value={po.id}>
                  {po.poNumber}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {scope === 'po' && linkedPos.length === 1 && (
        <div className="space-y-1">
          <Label className="text-xs">Purchase Order</Label>
          <div className="flex h-9 items-center">
            <Badge variant="secondary">{linkedPos[0]!.poNumber}</Badge>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Assignee (required)</Label>
          <ShipmentAssigneeSelect
            options={assignableOptions}
            value={assignee}
            onChange={setAssignee}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs">Due date</Label>
          <Input
            type="date"
            value={dueDate}
            min={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDueDate(e.target.value)}
            data-test="task-due-date"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Category</Label>
        {isAddingCategory ? (
          <div className="flex gap-2">
            <Input
              placeholder="New category name"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              data-test="task-new-category-input"
            />
            <Button
              type="button"
              size="sm"
              onClick={handleCreateCategory}
              disabled={!newCategoryName.trim() || isSubmitting}
            >
              Add
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setIsAddingCategory(false);
                setNewCategoryName('');
              }}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <Select value={categoryId} onValueChange={handleCategoryChange}>
            <SelectTrigger data-test="task-category-select">
              <SelectValue placeholder="No category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
              <SelectItem value={NEW_CATEGORY_VALUE}>
                <span className="flex items-center gap-1">
                  <Plus className="h-3 w-3" />
                  Add new category
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit || isSubmitting}
          data-test="task-submit"
        >
          {isSubmitting ? (
            <>
              <Spinner className="mr-2 h-4 w-4" />
              Creating...
            </>
          ) : (
            'Create Task'
          )}
        </Button>
      </div>
    </div>
  );
}
