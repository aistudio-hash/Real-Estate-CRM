import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/ui/form';

/** The Google Drive link of a project's site photos and videos: in the forms that add a project and on its page. */
export const DriveLinkField = ({ error, optional, ...input }: { error?: string; optional?: boolean } & ComponentProps<typeof Input>) => (
  <FormField label="Google Drive link for more photos & videos" optional={optional} error={error} hint="In Google Drive, share the folder with your team so they can open it.">
    {(p) => <Input type="url" inputMode="url" placeholder="https://drive.google.com/…" {...p} {...input} />}
  </FormField>
);
