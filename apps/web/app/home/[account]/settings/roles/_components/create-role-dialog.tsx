'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Shield, Plus } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import { PermissionSelector } from './permission-selector';
import { createCustomRoleAction } from '../_lib/server/role-actions';

const CreateRoleSchema = z.object({
  role_name: z.string()
    .min(3, 'Role name must be at least 3 characters')
    .max(50, 'Role name must be less than 50 characters')
    .regex(/^[a-z0-9_]+$/, 'Role name must be lowercase with underscores only'),
  display_name: z.string()
    .min(3, 'Display name must be at least 3 characters')
    .max(100, 'Display name must be less than 100 characters'),
  description: z.string()
    .min(10, 'Description must be at least 10 characters')
    .max(500, 'Description must be less than 500 characters'),
  permissions: z.array(z.string()).min(1, 'Select at least one permission'),
  hierarchy_level: z.number().min(50).max(999),
});

type CreateRoleFormData = z.infer<typeof CreateRoleSchema>;

interface CreateRoleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
}

export function CreateRoleDialog({
  open,
  onOpenChange,
  accountId,
}: CreateRoleDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateRoleFormData>({
    resolver: zodResolver(CreateRoleSchema),
    defaultValues: {
      role_name: '',
      display_name: '',
      description: '',
      permissions: [],
      hierarchy_level: 100, // Default middle-range hierarchy
    },
  });

  const onSubmit = (data: CreateRoleFormData) => {
    startTransition(async () => {
      try {
        const result = await createCustomRoleAction({
          accountId,
          ...data,
        });

        if (result.success) {
          toast.success('Role created successfully');
          form.reset();
          onOpenChange(false);
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to create role');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                <Trans i18nKey="teams:roles.create.title" />
              </DialogTitle>
              <DialogDescription>
                <Trans i18nKey="teams:roles.create.description" />
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <FormField
                control={form.control}
                name="role_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="teams:roles.fields.roleName" />
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., logistics_coordinator"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      <Trans i18nKey="teams:roles.fields.roleNameHelp" />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="display_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="teams:roles.fields.displayName" />
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., Logistics Coordinator"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      <Trans i18nKey="teams:roles.fields.displayNameHelp" />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="teams:roles.fields.description" />
                    </FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="e.g., Manages logistics operations and coordinates shipments"
                        className="resize-none"
                        rows={3}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="hierarchy_level"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="teams:roles.fields.hierarchyLevel" />
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        max={999}
                        {...field}
                        onChange={(e) => field.onChange(parseInt(e.target.value))}
                      />
                    </FormControl>
                    <FormDescription>
                      <Trans i18nKey="teams:roles.fields.hierarchyLevelHelp" />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="permissions"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="teams:roles.fields.permissions" />
                    </FormLabel>
                    <FormControl>
                      <PermissionSelector
                        value={field.value}
                        onChange={field.onChange}
                        accountId={accountId}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                <Trans i18nKey="common:cancel" />
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <>
                    <Spinner className="mr-2 h-4 w-4" />
                    <Trans i18nKey="teams:roles.creating" />
                  </>
                ) : (
                  <>
                    <Plus className="mr-2 h-4 w-4" />
                    <Trans i18nKey="teams:roles.create.button" />
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}