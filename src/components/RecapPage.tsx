import { useEffect, useState } from 'react';
import { Loader2, Share2 } from 'lucide-react';
import type { Recap } from '../lib/albums';
import { postPhotoLinks } from '../lib/postPhotos';
import { drawRecap } from '../lib/recapPicture';
import { sharePicture } from '../lib/sharePicture';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { Skeleton } from './ui/skeleton';

/** A month with friends as one picture to share. Nothing leaves the phone until they share it. */
export function RecapPage({ recap, onBack }: { recap: Recap; onBack: () => void }) {
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  // The one it opened with: the list behind it may refresh while it is open.
  const [shown] = useState(recap);
  useEffect(() => {
    let live = true, url = '';
    setFailed(false);
    postPhotoLinks(shown.photos).then((links) => drawRecap(shown, links.filter((l): l is string => !!l)))
      .then((blob) => { if (live) { url = URL.createObjectURL(blob); setPicture({ blob, url }); } }, () => { if (live) setFailed(true); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [shown, attempt]);
  const title = `${shown.month} with friends`;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const share = async () => {
    setBusy(true); setNote('');
    try { if (await sharePicture(picture!.blob, title) === 'saved') setNote('Saved to your downloads.'); } catch { setNote('That could not be shared. Try again.'); }
    setBusy(false);
  };
  return <FullPage title={title} onBack={onBack} footer={<>
      {note && <p role="status" className="mb-2 text-center text-small text-muted-foreground">{note}</p>}
      <button type="button" className="btn-primary btn-lg w-full" disabled={!picture || busy} onClick={() => void share()}>{busy ? <Loader2 size={19} className="animate-spin" aria-hidden /> : <Share2 size={19} aria-hidden />}Share recap</button></>}>
    <div className="mx-auto mt-4 w-full max-w-sm">
      {failed ? <LoadError onRetry={() => setAttempt((n) => n + 1)} />
        : picture ? <img src={picture.url} alt={`${title}: ${count(shown.days, 'day out', 'days out')}, ${count(shown.places, 'place', 'places')}, ${count(shown.mates, 'friend', 'friends')}`} className="mx-auto max-h-[62dvh] rounded-lg shadow-3" />
        : <Skeleton className="mx-auto aspect-[9/16] h-[62dvh] rounded-lg" />}
    </div>
  </FullPage>;
}
