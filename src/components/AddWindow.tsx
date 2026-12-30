import { useEffect, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, Images, Loader2, Plus, type LucideIcon } from 'lucide-react';
import { MEMORY_PHOTOS_MAX, type FriendActivity } from '../lib/supabase';
import { allAlbums } from '../lib/allAlbums';
import { usePostPhotos } from '../lib/usePostPhotos';
import { LoadError } from './LoadError';
import { Media } from './Media';
import { PlanIcon } from './PlanIcon';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

type Row = { icon: LucideIcon | typeof PlanIcon; tone: string; title: string; hint: string; onClick: () => void };
const rowLook = 'flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg p-3 text-left transition-transform active:scale-[.98] motion-reduce:active:scale-100';
export function BigRow({ icon: Icon, tone, title, hint, onClick }: Row) {
  return <button type="button" className={`${rowLook} ${tone}`} onClick={onClick}><Icon size={26} className="mx-1.5 shrink-0" aria-hidden />
    <span className="min-w-0 flex-1 text-foreground"><span className="block text-label">{title}</span><span className="block text-small text-muted-foreground">{hint}</span></span>
    <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden /></button>;
}

/** The menu's plus (founder, 26 Dec 2026): everything that can be added, from any page. Photos ask which album, in the same window. */
export function AddWindow({ start = 'what', onClose, onSave, onPlan, onNewAlbum, onPhotos }: {
  /** 'album': straight to which album the photos go in. */ start?: 'what' | 'album';
  onClose: () => void; onSave: () => void; onPlan: () => void; onNewAlbum: () => void; /** Photos for an album I am in. */ onPhotos: (album: string, files: File[]) => void;
}) {
  const [step, setStep] = useState<'what' | 'album'>(start);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-sm">
    {step === 'what' ? <>
      <DialogHeader><DialogTitle>What are we adding?</DialogTitle><DialogDescription className="sr-only">Choose one.</DialogDescription></DialogHeader>
      <div className="grid gap-2">
        <BigRow icon={Bookmark} tone="bg-primary-soft text-primary-text" title="Save a place" hint="From a link, a screenshot or its name" onClick={onSave} />
        <BigRow icon={PlanIcon} tone="bg-ai-soft text-ai" title="Create plan" hint="A night out, a day or a trip" onClick={onPlan} />
        <BigRow icon={Images} tone="bg-info-soft text-info" title="Add photos" hint="To an album, or start a new one" onClick={() => setStep('album')} />
      </div>
    </> : <WhichAlbum onBack={() => { if (start === 'album') onClose(); else setStep('what'); }} onNewAlbum={onNewAlbum} onPhotos={onPhotos} />}
  </DialogContent></Dialog>;
}

/** Choose an album: for new photos (`onPhotos`, a tap opens the phone's own), or for something else (`onPick`, which says why it can't be). */
export function WhichAlbum({ onBack, onNewAlbum, onPhotos, onPick }: { onBack: () => void; onNewAlbum: () => void; onPhotos?: (album: string, files: File[]) => void; onPick?: (album: FriendActivity) => Promise<string | null> }) {
  const [picking, setPicking] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null);
  const pick = async (item: FriendActivity) => { if (picking) return; setPicking(item.item_id); setProblem(null); setProblem(await onPick!(item)); setPicking(null); };
  const [albums, setAlbums] = useState<FriendActivity[] | null>(null), [failed, setFailed] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true;
    setFailed(false);
    // Posts from before albums have no name, and no photos can go in them.
    allAlbums().then((all) => { if (on) setAlbums(all.filter((a) => a.title)); }, () => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [again]);
  const covers = (albums ?? []).flatMap((a) => a.album?.[0]?.photo ?? []), { links } = usePostPhotos(covers);
  return <>
    <DialogHeader className="flex-row items-center gap-3 space-y-0 pr-10 text-left"><button type="button" className="page-round" aria-label="Back" onClick={onBack}><ChevronLeft size={24} aria-hidden /></button>
      <span className="min-w-0"><DialogTitle>Which album?</DialogTitle><DialogDescription className="sr-only">{onPick ? 'Choose the album to rank.' : 'Choose an album, then your photos.'}</DialogDescription></span></DialogHeader>
    <button type="button" className={`${rowLook} !min-h-16 bg-primary-soft`} onClick={onNewAlbum}><span className="grid size-12 shrink-0 place-items-center rounded-sm text-primary-text"><Plus size={26} aria-hidden /></span><span className="text-label">New album</span></button>
    {problem && <p role="alert" className="text-small text-destructive-text">{problem}</p>}
    {failed ? <LoadError onRetry={() => setAgain(again + 1)} /> : !albums ? <Loader2 className="mx-auto my-4 animate-spin text-muted-foreground" role="img" aria-label="Loading your albums" />
      : albums.length > 0 && <ul aria-label="Your albums" className="-mx-1 max-h-[42dvh] overflow-y-auto overscroll-contain px-1">{albums.map((item) => {
        const count = item.album?.length ?? 0, full = !onPick && count >= MEMORY_PHOTOS_MAX, cover = item.album?.[0]?.photo, url = cover && links?.[covers.indexOf(cover)];
        const row = <>
            <span className="relative size-12 shrink-0 overflow-hidden rounded-sm bg-muted">{url && <Media name={cover} url={url} className="size-full object-cover" />}</span>
            <span className="min-w-0 flex-1"><strong className="line-clamp-2 [overflow-wrap:anywhere]">{item.title}</strong><span className="block text-small text-muted-foreground">{full ? `Full: an album holds ${MEMORY_PHOTOS_MAX}` : `${count} ${count === 1 ? 'photo' : 'photos'}`}</span></span>
            {picking === item.item_id ? <Loader2 size={20} className="shrink-0 animate-spin" aria-hidden /> : !full && <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden />}</>;
        return <li key={item.item_id} className="border-t border-border first:border-0">
          {onPick ? <button type="button" disabled={!!picking} aria-label={`Rank ${item.title}`} onClick={() => void pick(item)} className="flex min-h-16 w-full items-center gap-3 rounded-md py-2 text-left">{row}</button> : <>
          {/* A label: one tap opens the phone's photos, with no page in between. */}
          <label className={`relative flex min-h-16 items-center gap-3 rounded-md py-2 focus-within:ring-2 focus-within:ring-ring ${full ? 'opacity-60' : 'cursor-pointer'}`}>
            <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple disabled={full} className="sr-only" aria-label={`Add photos to ${item.title}`}
              onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) onPhotos!(item.item_id, files); }} />{row}
          </label></>}</li>; })}</ul>}
  </>;
}
