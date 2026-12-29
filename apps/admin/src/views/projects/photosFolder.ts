import { toast } from '@/components/ui/feedback';

export const PHOTOS_HINT = 'Put any number of photos and videos in the folder, and share it as “Anyone with the link” so your team can see them here.';

/** After a new project is saved. The project exists by then, so a failure is only told: the link can be added on its page. */
export async function savePhotosFolder(save: (v: { id: string; url: string }) => Promise<void>, id: string, url = '') {
  if (!url) return;
  try { await save({ id, url }); }
  catch (e) { toast({ tone: 'error', title: 'Couldn’t save the photos link', body: `${(e as Error).message} Add it again under Photos & videos.` }); }
}
