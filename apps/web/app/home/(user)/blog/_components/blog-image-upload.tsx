'use client';

import { useRef, useState } from 'react';

import Image from 'next/image';

import { ImagePlus, Loader2, X } from 'lucide-react';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';

import {
  BLOG_MEDIA_ACCEPTED_TYPES,
  uploadBlogMedia,
} from '../_lib/blog-media';

interface BlogImageUploadProps {
  userId: string;
  value?: string;
  onUploaded: (url: string) => void;
  onCleared?: () => void;
  /** Renders a compact button only - used for inserting into the post body. */
  compact?: boolean;
  label?: string;
}

export function BlogImageUpload({
  userId,
  value,
  onUploaded,
  onCleared,
  compact,
  label = 'Upload image',
}: BlogImageUploadProps) {
  const supabase = useSupabase();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    // reset immediately so re-picking the same file still fires onChange
    event.target.value = '';

    if (!file) {
      return;
    }

    setError(null);
    setIsUploading(true);

    try {
      const url = await uploadBlogMedia({ client: supabase, file, userId });

      onUploaded(url);
    } catch (uploadError) {
      const message =
        uploadError instanceof Error
          ? uploadError.message
          : 'Could not upload this image.';

      setError(message);
    } finally {
      setIsUploading(false);
    }
  };

  const picker = (
    <input
      ref={inputRef}
      type={'file'}
      accept={BLOG_MEDIA_ACCEPTED_TYPES.join(',')}
      className={'hidden'}
      onChange={onFileSelected}
      data-test={'blog-image-file-input'}
    />
  );

  if (compact) {
    return (
      <>
        {picker}

        <Button
          type={'button'}
          variant={'outline'}
          size={'sm'}
          disabled={isUploading}
          onClick={() => inputRef.current?.click()}
          data-test={'blog-insert-image-button'}
        >
          <If
            condition={isUploading}
            fallback={<ImagePlus className={'mr-2 h-4 w-4'} />}
          >
            <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
          </If>
          {label}
        </Button>

        <If condition={error}>
          {(message) => (
            <p className={'text-destructive mt-2 text-sm'}>{message}</p>
          )}
        </If>
      </>
    );
  }

  return (
    <div className={'flex flex-col gap-y-3'}>
      {picker}

      <If condition={value}>
        {(url) => (
          <div
            className={
              'border-border relative h-48 w-full overflow-hidden rounded-md border'
            }
          >
            <Image
              src={url}
              alt={'Cover image preview'}
              fill
              className={'object-cover'}
              sizes={'(max-width: 768px) 100vw, 640px'}
            />
          </div>
        )}
      </If>

      <div className={'flex items-center gap-x-2'}>
        <Button
          type={'button'}
          variant={'outline'}
          size={'sm'}
          disabled={isUploading}
          onClick={() => inputRef.current?.click()}
          data-test={'blog-cover-upload-button'}
        >
          <If
            condition={isUploading}
            fallback={<ImagePlus className={'mr-2 h-4 w-4'} />}
          >
            <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
          </If>
          {value ? 'Replace image' : label}
        </Button>

        <If condition={Boolean(value) && Boolean(onCleared)}>
          <Button
            type={'button'}
            variant={'ghost'}
            size={'sm'}
            disabled={isUploading}
            onClick={() => onCleared?.()}
            data-test={'blog-cover-remove-button'}
          >
            <X className={'mr-2 h-4 w-4'} />
            Remove
          </Button>
        </If>
      </div>

      <If condition={error}>
        {(message) => <p className={'text-destructive text-sm'}>{message}</p>}
      </If>
    </div>
  );
}
