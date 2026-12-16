'use client';

import { useState, useEffect, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@kit/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Textarea } from '@kit/ui/textarea';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { Badge } from '@kit/ui/badge';
import { Calendar, Plus, X, User, Building2, Star, Tag, Check } from 'lucide-react';

import {
  createTaskAction,
  getAssignableUsersAction,
  getAccountTaskCategoriesAction,
  createTaskCategoryAction,
} from '../../_lib/server/task-actions';

// Form schema
const TaskFormSchema = z.object({
  content: z.string().min(1, 'Description is required').max(2000),
  categoryId: z.string().min(1, 'Category is required'),
  assigneeType: z.enum(['user', 'account']),
  assigneeId: z.string().min(1, 'Assignee is required'),
  dueDate: z.string().optional(),
  lineItemId: z.string().optional(),
});

type TaskFormData = z.infer<typeof TaskFormSchema>;

interface Assignee {
  type: 'internal' | 'lsp';
  userId: string | null;
  accountId: string | null;
  name: string;
  email: string;
  role: string;
  isDefault: boolean;
}

interface Category {
  id: string;
  name: string;
  is_default?: boolean;
}

interface LineItem {
  id: string;
  description: string;
}

interface TaskCreationFormProps {
  invoiceId: string;
  accountId: string;
  accountSlug: string;
  lineItems?: LineItem[];
  preselectedLineItemId?: string;
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function TaskCreationForm({
  invoiceId,
  accountId,
  accountSlug,
  lineItems = [],
  preselectedLineItemId,
  onSuccess,
  onCancel,
}: TaskCreationFormProps) {
  const [isPending, startTransition] = useTransition();
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [assignees, setAssignees] = useState<{
    internal: Assignee[];
    lsp: Assignee[];
    all: Assignee[];
    defaultAssignee: Assignee | null;
    invoiceVendorId: string | null;
  }>({ internal: [], lsp: [], all: [], defaultAssignee: null, invoiceVendorId: null });
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCategoryPending, startCategoryTransition] = useTransition();

  const form = useForm<TaskFormData>({
    resolver: zodResolver(TaskFormSchema),
    defaultValues: {
      content: '',
      categoryId: '',
      assigneeType: 'user',
      assigneeId: '',
      dueDate: '',
      lineItemId: preselectedLineItemId || '',
    },
  });

  // Load categories and assignable users on mount
  useEffect(() => {
    async function loadData() {
      setIsLoadingData(true);
      try {
        const [categoriesResult, assignablesResult] = await Promise.all([
          getAccountTaskCategoriesAction({ accountId }),
          getAssignableUsersAction({ accountId, invoiceId }),
        ]);

        if (categoriesResult?.data) {
          setCategories(categoriesResult.data);
        }

        if (assignablesResult?.data) {
          setAssignees(assignablesResult.data);

          // Set default assignee if available
          if (assignablesResult.data.defaultAssignee) {
            const defaultAssignee = assignablesResult.data.defaultAssignee;
            if (defaultAssignee.userId) {
              form.setValue('assigneeType', 'user');
              form.setValue('assigneeId', defaultAssignee.userId);
            } else if (defaultAssignee.accountId) {
              form.setValue('assigneeType', 'account');
              form.setValue('assigneeId', defaultAssignee.accountId);
            }
          }
        }
      } catch (error) {
        console.error('Error loading form data:', error);
        toast.error('Failed to load form data');
      } finally {
        setIsLoadingData(false);
      }
    }

    loadData();
  }, [accountId, invoiceId, form]);

  const onSubmit = (data: TaskFormData) => {
    startTransition(async () => {
      try {
        await createTaskAction({
          invoiceId,
          accountId,
          accountSlug,
          content: data.content,
          assigneeUserId: data.assigneeType === 'user' ? data.assigneeId : undefined,
          assigneeAccountId: data.assigneeType === 'account' ? data.assigneeId : undefined,
          taskCategoryId: data.categoryId,
          dueDate: data.dueDate ? new Date(data.dueDate).toISOString() : undefined,
          lineItemId: data.lineItemId && data.lineItemId !== 'none' ? data.lineItemId : undefined,
        });

        toast.success('Task created successfully');
        form.reset();
        onSuccess?.();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to create task');
      }
    });
  };

  const handleCreateCategory = () => {
    if (!newCategoryName.trim()) {
      toast.error('Please enter a category name');
      return;
    }

    // Check for duplicate
    const exists = categories.some(
      (c) => c.name.toLowerCase() === newCategoryName.trim().toLowerCase()
    );
    if (exists) {
      toast.error('Category already exists');
      return;
    }

    startCategoryTransition(async () => {
      try {
        const result = await createTaskCategoryAction({
          accountId,
          categoryName: newCategoryName.trim(),
        });

        if (result?.data) {
          const newCategory = result.data;
          setCategories((prev) => [...prev, newCategory]);
          form.setValue('categoryId', newCategory.id);
          toast.success('Category created');
          setNewCategoryName('');
          setIsCreatingCategory(false);
        }
      } catch (error) {
        toast.error((error as Error).message || 'Failed to create category');
      }
    });
  };

  const handleCancelCreateCategory = () => {
    setNewCategoryName('');
    setIsCreatingCategory(false);
  };

  const handleAssigneeChange = (value: string) => {
    // Value format: "user:{id}" or "account:{id}"
    const [type, id] = value.split(':');
    form.setValue('assigneeType', type === 'user' ? 'user' : 'account');
    form.setValue('assigneeId', id!);
  };

  // Get current assignee value for the select
  const currentAssigneeValue = form.watch('assigneeId')
    ? `${form.watch('assigneeType')}:${form.watch('assigneeId')}`
    : '';

  // Get selected category for display
  const selectedCategory = categories.find((c) => c.id === form.watch('categoryId'));

  if (isLoadingData) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner className="h-6 w-6" />
        <span className="ml-2 text-sm text-muted-foreground">Loading...</span>
      </div>
    );
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {/* Description */}
        <FormField
          control={form.control}
          name="content"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description *</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Describe the task or issue that needs to be addressed..."
                  className="min-h-[100px]"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Provide clear instructions for the assignee
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Category */}
        <FormField
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Category *</FormLabel>
              <FormControl>
                {!isCreatingCategory ? (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select category">
                        {selectedCategory && (
                          <div className="flex items-center gap-2">
                            <Tag className="h-4 w-4" />
                            <span>{selectedCategory.name}</span>
                          </div>
                        )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          <div className="flex items-center gap-2">
                            <Tag className="h-4 w-4" />
                            <span>{category.name}</span>
                            {category.is_default && (
                              <Badge variant="outline" className="text-xs px-1 py-0">
                                Default
                              </Badge>
                            )}
                          </div>
                        </SelectItem>
                      ))}

                      {/* Add new category option */}
                      <div
                        className="relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground border-t mt-1 pt-2"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsCreatingCategory(true);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        <span>Add new category</span>
                      </div>
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 relative">
                      <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        placeholder="Enter category name"
                        className="pl-9"
                        disabled={isCategoryPending}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCreateCategory();
                          } else if (e.key === 'Escape') {
                            handleCancelCreateCategory();
                          }
                        }}
                      />
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={handleCreateCategory}
                      disabled={isCategoryPending || !newCategoryName.trim()}
                    >
                      <Check className="h-4 w-4 text-green-600" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={handleCancelCreateCategory}
                      disabled={isCategoryPending}
                    >
                      <X className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                )}
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Assignee */}
        <FormField
          control={form.control}
          name="assigneeId"
          render={() => (
            <FormItem>
              <FormLabel>Assign To *</FormLabel>
              <FormControl>
                <Select value={currentAssigneeValue} onValueChange={handleAssigneeChange}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select assignee" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    {/* Team Members */}
                    {assignees.internal.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="flex items-center gap-2">
                          <User className="h-4 w-4" />
                          Team Members
                        </SelectLabel>
                        {assignees.internal.map((member) => (
                          <SelectItem
                            key={`user:${member.userId}`}
                            value={`user:${member.userId}`}
                          >
                            <div className="flex items-center gap-2">
                              <span>{member.name}</span>
                              {member.email && (
                                <span className="text-xs text-muted-foreground">
                                  ({member.email})
                                </span>
                              )}
                              {member.isDefault && (
                                <Badge variant="outline" className="text-xs px-1 py-0">
                                  <Star className="h-3 w-3 mr-1 text-yellow-500" />
                                  Default
                                </Badge>
                              )}
                              {member.role && (
                                <Badge variant="secondary" className="text-xs px-1 py-0">
                                  {member.role}
                                </Badge>
                              )}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}

                    {/* LSP Partners */}
                    {assignees.lsp.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="flex items-center gap-2">
                          <Building2 className="h-4 w-4" />
                          {assignees.invoiceVendorId ? 'Invoice Vendor' : 'LSP Partners'}
                        </SelectLabel>
                        {assignees.lsp.map((lsp) => (
                          <SelectItem
                            key={`account:${lsp.accountId}`}
                            value={`account:${lsp.accountId}`}
                          >
                            <div className="flex items-center gap-2">
                              <span>{lsp.name}</span>
                              {assignees.invoiceVendorId === lsp.accountId ? (
                                <Badge variant="default" className="text-xs px-1 py-0">
                                  Matched Vendor
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs px-1 py-0">
                                  LSP
                                </Badge>
                              )}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                  </SelectContent>
                </Select>
              </FormControl>
              <FormDescription>
                {assignees.invoiceVendorId
                  ? 'Vendor matched from rate card validation'
                  : 'Select a team member or LSP partner'}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Due Date */}
        <FormField
          control={form.control}
          name="dueDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Due Date</FormLabel>
              <FormControl>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="date"
                    className="pl-9"
                    min={new Date().toISOString().split('T')[0]}
                    {...field}
                  />
                </div>
              </FormControl>
              <FormDescription>Optional deadline for task completion</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Line Item (optional) */}
        {lineItems.length > 0 && (
          <FormField
            control={form.control}
            name="lineItemId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Related Line Item</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a line item (optional)" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">No specific line item</SelectItem>
                    {lineItems.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormDescription>
                  Link this task to a specific line item
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {/* Form Actions */}
        <div className="flex justify-end gap-2 pt-4 border-t">
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              <X className="h-4 w-4 mr-2" />
              Cancel
            </Button>
          )}
          <Button type="submit" disabled={isPending}>
            {isPending ? (
              <>
                <Spinner className="h-4 w-4 mr-2" />
                Creating...
              </>
            ) : (
              <>
                <Plus className="h-4 w-4 mr-2" />
                Create Task
              </>
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
