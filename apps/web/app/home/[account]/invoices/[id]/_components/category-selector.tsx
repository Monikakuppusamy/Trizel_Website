'use client';

import { useState, useTransition } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';
import { Plus, Tag, Check, X } from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import { createTaskCategoryAction } from '../../_lib/server/task-actions';

interface Category {
  id: string;
  name: string;
}

interface CategorySelectorProps {
  categories: Category[];
  accountId: string;
  value?: string;
  onChange: (categoryId: string) => void;
  onCategoryCreated?: (category: Category) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function CategorySelector({
  categories,
  accountId,
  value,
  onChange,
  onCategoryCreated,
  placeholder = 'Select category',
  disabled = false,
}: CategorySelectorProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isPending, startTransition] = useTransition();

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

    startTransition(async () => {
      try {
        const result = await createTaskCategoryAction({
          accountId,
          categoryName: newCategoryName.trim(),
        });

        if ((result as any)?.data?.id ?? (result as any)?.id) {
          const resultId = (result as any)?.data?.id ?? (result as any)?.id;
          const newCategory = {
            id: resultId,
            name: newCategoryName.trim(),
          };

          onCategoryCreated?.(newCategory);
          onChange(resultId);
          toast.success('Category created');
          setNewCategoryName('');
          setIsCreating(false);
        }
      } catch (error) {
        toast.error((error as Error).message || 'Failed to create category');
      }
    });
  };

  const handleCancelCreate = () => {
    setNewCategoryName('');
    setIsCreating(false);
  };

  // Get selected category for display
  const selectedCategory = categories.find((c) => c.id === value);

  return (
    <div className="space-y-2">
      {!isCreating ? (
        <Select value={value} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder={placeholder}>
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
                </div>
              </SelectItem>
            ))}

            {/* Add new category option */}
            <div
              className="relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground border-t mt-1 pt-2"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsCreating(true);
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
              disabled={isPending}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleCreateCategory();
                } else if (e.key === 'Escape') {
                  handleCancelCreate();
                }
              }}
            />
          </div>
          <Button
            size="icon"
            variant="ghost"
            onClick={handleCreateCategory}
            disabled={isPending || !newCategoryName.trim()}
          >
            <Check className="h-4 w-4 text-green-600" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={handleCancelCreate}
            disabled={isPending}
          >
            <X className="h-4 w-4 text-red-600" />
          </Button>
        </div>
      )}
    </div>
  );
}
