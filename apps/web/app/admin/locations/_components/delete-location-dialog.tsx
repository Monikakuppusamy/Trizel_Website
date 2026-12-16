'use client';

import { useTransition } from 'react';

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
import { toast } from '@kit/ui/sonner';

import { deleteLocationAction } from '../_lib/server/location-actions';

interface Location {
  id: string;
  location_code: string;
  description: string;
  city_name: string;
}

interface DeleteLocationDialogProps {
  location: Location;
  onClose: () => void;
}

export function DeleteLocationDialog({ location, onClose }: DeleteLocationDialogProps) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      const result = await deleteLocationAction({ id: location.id });
      
      if (result.success) {
        toast.success('Location deleted successfully');
        onClose();
      } else {
        toast.error(result.error || 'Failed to delete location');
      }
    });
  };

  return (
    <AlertDialog open={true} onOpenChange={onClose}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Location</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete this location? This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        
        <div className="rounded-lg border p-4 bg-muted/50">
          <div className="space-y-1">
            <p className="font-medium">{location.location_code} - {location.description}</p>
            <p className="text-sm text-muted-foreground">{location.city_name}</p>
          </div>
        </div>
        
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isPending ? 'Deleting...' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}