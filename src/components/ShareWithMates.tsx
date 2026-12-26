import { useEffect, useState } from 'react';
import { CalendarPlus, ImagePlus, Images, Loader2, MapPin, Trophy, X } from 'lucide-react';
import { shortDay } from '../lib/albums';
import { checkActivitySharing, setActivitySharing, useActivitySharing } from '../lib/activitySharing';
import { nameList } from '../lib/friendActivity';
import { fetchAlbumRankings, setAlbumLists, type FriendActivity, type ReadyPlan } from '../lib/supabase';
import { BigRow, WhichAlbum } from './AddWindow';
import { Face } from './Face';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * Under "Your friends" (founder, 26 Dec 2026): small, and about places, not a post box. After a plan it asks about that plan, and one
 * tap starts its album.
 */
export function ShareBar({ plan, names, yesterday, onOpen, onAlbum, onSkip }: { /** One that has just ended. */ plan?: ReadyPlan; /** Who was there. */ names: string[]; yesterday: string; onOpen: () => void; onAlbum: (plan: ReadyPlan) => void; onSkip: (plan: ReadyPlan) => void }) {
  const look = 'flex min-h-14 w-full items-center gap-3 rounded-lg bg-muted py-2 pl-3 pr-4 text-left';
  if (!plan) return <button type="button" className={look} onClick={onOpen}><Face name="You" /><span className="min-w-0 flex-1 text-muted-foreground">Been somewhere good?</span><Images size={22} className="shrink-0 text-ai" aria-hidden /></button>;
  const day = plan.day === yesterday ? 'Yesterday' : shortDay(`${plan.day}T12:00`), who = names.length > 3 ? `${names.length} friends` : nameList(names.map((name) => ({ name })));
  return <div className="relative"><button type="button" className={`${look} pr-12`} onClick={() => onAlbum(plan)}><Face name="You" />
      <span className="min-w-0 flex-1"><span className="line-clamp-2 text-label [overflow-wrap:anywhere]">How was {plan.title}?</span><span className="block text-small text-muted-foreground">{day}{who && `, with ${who}`}. Add your photos</span></span></button>
    <button type="button" aria-label={`No album for ${plan.title}`} onClick={() => onSkip(plan)} className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground"><X size={17} aria-hidden /></button></div>;
}

/** What do they want to share? Photos and rankings then ask which album, in the same window. */
export function ShareWindow({ userId, onClose, onWent, onNewAlbum, onPhotos, onRank, onEvent }: {
  userId: string; onClose: () => void; /** One place, with stars. */ onWent: () => void; onNewAlbum: () => void; onPhotos: (album: string, files: File[]) => void; onRank: (album: string) => void; onEvent: () => void;
}) {
  const [step, setStep] = useState<'what' | 'photos' | 'rank' | 'sharing'>('what'), { sharing } = useActivitySharing(), [turning, setTurning] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { void checkActivitySharing(userId); }, [userId]);
  /** Mates only see plans of someone who shares what they do, so that comes first, and in plain words. */
  const turnOn = async () => { setTurning(true); setFailed(false); try { await setActivitySharing(userId, true); onEvent(); } catch { setFailed(true); } setTurning(false); };
  /** The reason it can't be ranked, or nothing. */
  const rank = async (item: FriendActivity) => {
    try {
      const lists = await fetchAlbumRankings(item.item_id);
      if (!lists?.tiers && !lists?.numbers) {
        if (!item.is_own) return `${item.display_name} has not turned on rankings in ${item.title}.`;
        await setAlbumLists(item.item_id, true, true);
      }
    } catch { return 'That did not work. Check your connection and try again.'; }
    onRank(item.item_id);
    return null;
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-sm">
    {step === 'what' ? <>
      <DialogHeader><DialogTitle>Share with your friends</DialogTitle><DialogDescription className="sr-only">Choose one.</DialogDescription></DialogHeader>
      <div className="grid gap-2">
        <BigRow icon={MapPin} tone="bg-primary-soft text-primary-text" title="I went somewhere" hint="Pick a place and give it a rating" onClick={onWent} />
        <BigRow icon={ImagePlus} tone="bg-ai-soft text-ai" title="Add photos" hint="To an album, or start a new one" onClick={() => setStep('photos')} />
        <BigRow icon={Trophy} tone="bg-ai-soft text-ai" title="Rank places" hint="S to D, or 1, 2, 3" onClick={() => setStep('rank')} />
        <BigRow icon={CalendarPlus} tone="bg-ai-soft text-ai" title="Open an event" hint="Friends can ask to join" onClick={() => { if (sharing === true) onEvent(); else setStep('sharing'); }} />
      </div>
    </> : step === 'sharing' ? <>
      <DialogHeader><DialogTitle>Let your friends see you first</DialogTitle><DialogDescription>Friends can't see your plans yet. Turning this on also shows them the places you save and visit. You can change it any time in Settings.</DialogDescription></DialogHeader>
      {failed && <p role="alert" className="text-small text-destructive-text">That could not be saved. Check your connection and try again.</p>}
      <button type="button" className="btn-primary w-full" disabled={turning} onClick={() => void turnOn()}>{turning && <Loader2 size={16} className="animate-spin" aria-hidden />}Turn on and carry on</button>
      <button type="button" className="btn-outline w-full" disabled={turning} onClick={() => setStep('what')}>Not now</button>
    </> : <WhichAlbum key={step} onBack={() => setStep('what')} onNewAlbum={onNewAlbum} {...(step === 'photos' ? { onPhotos } : { onPick: rank })} />}
  </DialogContent></Dialog>;
}
