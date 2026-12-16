'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Shield, Save, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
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
import { Label } from '@kit/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';

import { PermissionSelector } from './permission-selector';
import { updateCustomRoleAction, deleteCustomRoleAction } from '../_lib/server/role-actions';

const UpdateRoleSchema = z.object({
  display_name: z.string()
    .min(3, 'Display name must be at least 3 characters')
    .max(100, 'Display name must be less than 100 characters'),
  description: z.string()
    .min(10, 'Description must be at least 10 characters')
    .max(500, 'Description must be less than 500 characters'),
  permissions: z.array(z.string()).min(1, 'Select at least one permission'),
  hierarchy_level: z.number().min(50).max(999),
});

type UpdateRoleFormData = z.infer<typeof UpdateRoleSchema>;

interface EditRoleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  roleName: string;
}

export function EditRoleDialog({
  open,
  onOpenChange,
  accountId,
  roleName,
}: EditRoleDialogProps) {
  const router = useRouter();
  const supabase = useSupabase();
  const [isPending, startTransition] = useTransition();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const { data: roleData, isLoading } = useQuery({
    queryKey: ['custom-role', accountId, roleName],
    queryFn: async () => {
      // Get role details
      const { data: role, error: roleError } = await supabase
        .from('account_custom_roles')
        .select('*')
        .eq('account_id', accountId)
        .eq('role_name', roleName)
        .single();

      if (roleError) throw roleError;

      // Get role permissions
      const { data: permissions, error: permError } = await supabase
        .from('account_role_permissions')
        .select('permission')
        .eq('account_id', accountId)
        .eq('role_name', roleName);

      if (permError) throw permError;

      return {
        ...role,
        permissions: permissions?.map(p => p.permission) || [],
      };
    },
    enabled: open && !!roleName,
  });

  const form = useForm<UpdateRoleFormData>({
    resolver: zodResolver(UpdateRoleSchema),
    defaultValues: {
      display_name: '',
      description: '',
      permissions: [],
      hierarchy_level: 100,
    },
  });

  useEffect(() => {
    if (roleData) {
      form.reset({
        display_name: roleData.display_name,
        description: roleData.description || '',
        permissions: roleData.permissions,
        hierarchy_level: roleData.hierarchy_level,
      });
    }
  }, [roleData, form]);

  const onSubmit = (data: UpdateRoleFormData) => {
    startTransition(async () => {
      try {
        const result = await updateCustomRoleAction({
          accountId,
          role_name: roleName,
          ...data,
        });

        if (result.success) {
          toast.success('Role updated successfully');
          onOpenChange(false);
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to update role');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteCustomRoleAction({
        accountId,
        role_name: roleName,
      });

      if (result.success) {
        toast.success('Role deleted successfully');
        setShowDeleteDialog(false);
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(result.error || 'Failed to delete role');
      }
    } catch (error) {
      toast.error('An unexpected error occurred');
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  <Trans i18nKey="teams:roles.edit.title" />
                </DialogTitle>
                <DialogDescription>
                  <Trans i18nKey="teams:roles.edit.description" values={{ role: roleData?.display_name }} />
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 py-4">
                <div>
                  <Label className="text-muted-foreground">
                    <Trans i18nKey="teams:roles.fields.roleName" />
                  </Label>
                  <p className="text-sm font-mono mt-1">{roleName}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    <Trans i18nKey="teams:roles.fields.roleNameImmutable" />
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="display_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        <Trans i18nKey="teams:roles.fields.displayName" />
                      </FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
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
                          min={50}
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

              <DialogFooter className="flex justify-between">
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setShowDeleteDialog(true)}
                  disabled={isPending}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  <Trans i18nKey="teams:roles.delete.button" />
                </Button>
                
                <div className="flex gap-2">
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
                        <Trans i18nKey="teams:roles.updating" />
                      </>
                    ) : (
                      <>
                        <Save className="mr-2 h-4 w-4" />
                        <Trans i18nKey="teams:roles.update.button" />
                      </>
                    )}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans i18nKey="teams:roles.delete.confirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans 
                i18nKey="teams:roles.delete.confirmDescription" 
                values={{ role: roleData?.display_name }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>
              <Trans i18nKey="common:cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  <Trans i18nKey="teams:roles.deleting" />
                </>
              ) : (
                <Trans i18nKey="teams:roles.delete.confirm" />
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}