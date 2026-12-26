import { useState } from 'react';
import { Copy, FolderInput, Trash2, type LucideIcon } from 'lucide-react';
import { copyAlbumPhotos, moveAlbumPhotos, removeMemoryItem } from '../lib/supabase';
import type { Shot } from '../lib/albums';
import { memoryProblem } from '../lib/memoryPlaces';
import { copyPostPhotos, removePostPhotos } from '../lib/postPhotos';
import { ConfirmDialog } from './ConfirmDialog';
import type { MoreAction } from './MoreMenu';
import { PickAlbum } from './PickAlbum';

export type PhotoJob = 'move' | 'copy' | 'delete';
export const countPhotos = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;
/** The same words and order wherever photos can be moved, added to another album or deleted (founder, 26 Dec 2026: "Move" and "Copy" weren't clear). */
const JOBS: { job: PhotoJob; label: string; hint: string; icon: LucideIcon }[] = [
  { job: 'move', label: 'Move to album', hint: 'It leaves this album', icon: FolderInput },
  { job: 'copy', label: 'Add to album', hint: 'It stays here too', icon: Copy },
  { job: 'delete', label: 'Delete', hint: '', icon: Trash2 },
];
/** Only the photos I added can go to another album. */
const allowed = (job: PhotoJob, shots: Shot[]) => shots.every((s) => job === 'delete' ? s.can_remove : s.is_own);

/** For one photo's options. */
export const jobActions = (shot: Shot, start: (job: PhotoJob, shots: Shot[]) => void): MoreAction[] =>
  JOBS.filter((j) => allowed(j.job, [shot])).map(({ job, label, hint, icon }) => ({ label, hint: hint || undefined, icon, danger: job === 'delete', onChoose: () => start(job, [shot]) }));

/** Moving, adding to another album and deleting: the windows they ask in, and the work itself. */
export function usePhotoJobs({ userId, onDone, onGone }: { userId: string; /** All of it worked. */ onDone: (words: string) => void; /** These were deleted, even when others were not. */ onGone: (ids: string[]) => void }) {
  const [doing, setDoing] = useState<{ job: PhotoJob; shots: Shot[] } | null>(null);
  const job = doing?.job, shots = doing?.shots ?? [];
  const finish = (words: string) => { setDoing(null); onDone(words); };
  const send = async (to: { item_id: string; title?: string | null }, these: Shot[]) => {
    const ids = these.map((p) => p.id), copy = job === 'copy';
    try {
      if (copy) {
        const files = await copyPostPhotos(userId, these.map((p) => p.photo));
        try { await copyAlbumPhotos(ids, files, to.item_id); } catch (e) { void removePostPhotos(files); throw e; }
      } else await moveAlbumPhotos(ids, to.item_id);
    } catch (e) { return memoryProblem(e, `They could not be ${copy ? 'added' : 'moved'}. Check your connection and try again.`); }
    finish(`${countPhotos(ids.length)} ${copy ? 'added' : 'moved'} to ${to.title}.`);
    return null;
  };
  const remove = async () => {
    const n = shots.length, gone: Shot[] = [];
    // A few at a time. One that was gone already is as good as deleted.
    for (let i = 0; i < n; i += 4) await Promise.all(shots.slice(i, i + 4).map((p) => removeMemoryItem(p.id).then(() => { gone.push(p); }, (e) => { if ((e as { code?: string } | null)?.code === 'P0002') gone.push(p); })));
    // Only my own files can be deleted; anyone else's can no longer be seen.
    const files = gone.map((p) => p.photo).filter((f) => f.startsWith(`${userId}/`));
    if (files.length) void removePostPhotos(files);
    if (gone.length) { onGone(gone.map((p) => p.id)); setDoing({ job: 'delete', shots: shots.filter((p) => !gone.includes(p)) }); }
    if (gone.length < n) throw new Error('not all');
    finish(`${countPhotos(n)} deleted.`);
  };
  const windows = <>
    {(job === 'move' || job === 'copy') && <PickAlbum photos={shots} copy={job === 'copy'} onDone={send} onClose={() => setDoing(null)} />}
    <ConfirmDialog open={job === 'delete'} onOpenChange={(o) => { if (!o) setDoing(null); }} title={`Delete ${countPhotos(shots.length)}?`} body={`${shots.length === 1 ? 'It leaves its album' : 'They leave their albums'} for everyone. This can't be undone.`} confirm={`Delete ${countPhotos(shots.length)}`} onConfirm={remove} />
  </>;
  return { start: (what: PhotoJob, these: Shot[]) => setDoing({ job: what, shots: these }), windows };
}

/** One slim bar while photos are being chosen: most used first, and Delete last and apart. */
export function PhotoBar({ shots, onJob }: { shots: Shot[]; onJob: (job: PhotoJob) => void }) {
  const others = shots.some((s) => !s.is_own);
  return <div>
    {others && <p className="mx-auto mb-2 w-fit rounded-full bg-foreground px-4 py-1.5 text-center text-small font-semibold text-background">Only photos you added can go to another album.</p>}
    <div role="group" aria-label="What to do with them" className="flex rounded-[20px] bg-popover p-1.5 shadow-3">{JOBS.map(({ job, label, icon: Icon }) => <button key={job} type="button" disabled={!shots.length || !allowed(job, shots)} onClick={() => onJob(job)}
      className={`grid min-h-[52px] min-w-0 content-center justify-items-center gap-0.5 rounded-[14px] px-1 text-small font-semibold active:bg-muted disabled:opacity-40 ${job === 'delete' ? 'ml-3.5 flex-[.7] text-destructive-text' : 'flex-1'}`}>
      <Icon size={20} className={job === 'delete' ? '' : 'text-info'} aria-hidden />{label}</button>)}</div>
  </div>;
}
