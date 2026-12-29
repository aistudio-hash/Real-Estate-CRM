/** Choosing and sending site photos and videos: shared by a project's page and the forms that add a project. */
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { useAddProjectMedia } from '@/data/queries';
import { MEDIA_MAX_MB, MEDIA_TYPES, mediaFileSchema } from '@/data/schemas';
import { Button, type ButtonProps } from '@/components/ui/button';
import { toast } from '@/components/ui/feedback';

const refused = (file: File, why: string) => toast({ tone: 'error', title: `Couldn’t add ${file.name}`, body: why });

/** Opens the file picker. Files that can't be used are named with the reason; the others go to `onFiles`. */
export function AddFilesButton({ onFiles, busy, variant }: { onFiles: (files: File[]) => void; busy?: string; variant?: ButtonProps['variant'] }) {
  const picker = useRef<HTMLInputElement>(null);
  const pick = (files: File[]) => {
    const good = files.filter((file) => {
      const checked = mediaFileSchema.safeParse({ type: file.type, size: file.size });
      if (!checked.success) refused(file, checked.error.issues[0]!.message);
      return checked.success;
    });
    if (good.length) onFiles(good);
  };
  return (
    <>
      <Button variant={variant} loading={!!busy} onClick={() => picker.current?.click()}>{!busy && <ImagePlus />}<span aria-live="polite">{busy || 'Add files'}</span></Button>
      <input ref={picker} type="file" multiple hidden aria-label="Photos or videos to add" accept={Object.keys(MEDIA_TYPES).join(',')}
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; pick(files); }} />
    </>
  );
}

/** Sends files to a project and says how it went. `busy` is the progress text. Resolves false when the person left the screen meanwhile. */
export function useUploadMedia() {
  const add = useAddProjectMedia();
  const [busy, setBusy] = useState('');
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const upload = async (id: string, projectName: string, files: File[]) => {
    let added = 0;
    // One after another: several videos at once would stall on a phone's connection.
    for (const [i, file] of files.entries()) {
      setBusy(`Adding ${i + 1} of ${files.length}`);
      try { await add.mutateAsync({ id, file }); added++; } catch (e) { refused(file, (e as Error).message); }
    }
    setBusy('');
    if (added) toast({ tone: 'success', title: added === 1 ? 'Added 1 file' : `Added ${added} files`, body: projectName });
    return here.current;
  };
  return { busy, upload };
}

export interface PickedFile { file: File; url: string }

/** In a form for a new project: the files wait here and are sent once the project exists. */
export function MediaField({ picked, onChange }: { picked: PickedFile[]; onChange: (picked: PickedFile[]) => void }) {
  const drop = (p: PickedFile) => { URL.revokeObjectURL(p.url); onChange(picked.filter((x) => x !== p)); };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1.5 text-sm font-semibold text-fg">Photos & videos <span className="font-normal text-fg-muted">(optional)</span></legend>
      <div className="flex flex-wrap items-center gap-3">
        <AddFilesButton variant="secondary" onFiles={(files) => onChange([...picked, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))])} />
        <p className="text-xs text-fg-muted">Site photos and videos, up to {MEDIA_MAX_MB} MB each.</p>
      </div>
      {picked.length > 0 && <ul className="grid grid-cols-4 gap-3 max-sm:grid-cols-2" aria-label="Chosen photos and videos">
        {picked.map((p) => (
          <li key={p.url} className="relative overflow-hidden rounded-md border border-subtle bg-sunken">
            {p.file.type.startsWith('video/') ? <video src={p.url} muted playsInline preload="metadata" aria-label={p.file.name} className="aspect-[4/3] w-full bg-black object-contain" />
              : <img src={p.url} alt={p.file.name} className="aspect-[4/3] w-full object-cover" />}
            <p className="truncate px-2 py-1 text-xs text-fg-secondary" aria-hidden>{p.file.name}</p>
            <button type="button" aria-label={`Take out ${p.file.name}`} onClick={() => drop(p)}
              className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full bg-black/75 text-white hover:bg-black"><X className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>}
    </fieldset>
  );
}
