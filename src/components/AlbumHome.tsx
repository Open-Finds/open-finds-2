import type { ReactNode } from 'react';
import { ChevronRight, Crown, Lock, MapPin, MessageCircle, MoreHorizontal, Users } from 'lucide-react';
import type { Shot } from '../lib/albums';
import type { Words } from '../lib/albumPeople';
import { nameList } from '../lib/friendActivity';
import { isVideo } from '../lib/postPhotos';
import { coverShops, inTier, nth, TIER_LOOK, TIERS, type Ranker, type Tier } from '../lib/ranking';
import type { RankView } from './RankBoard';
import { Bubble } from './Bubble';
import { Face, Faces } from './Face';
import { Media } from './Media';
import { ShopPicture } from './ShopPicture';
import { VenueLabel } from './VenuePhotoCard';

export type RankingWidget = {
  rankers: Ranker[]; view: RankView; /** Left out with only one list: there is nothing to switch to. */ onView?: (view: RankView) => void;
  photoOf: (id: string) => string | null; nameOf: (id: string) => string; /** What to do first, while nobody has ranked anything. */ start: string;
};
const widget = 'relative min-w-0 overflow-hidden rounded-lg border p-2.5 text-left', beside = 'grid auto-cols-fr grid-flow-col gap-2';

/** The ranking as a widget: the first letters that have a shop, or the best three. All of it opens in a window. */
function Ranking({ rankers, view, onView, photoOf, nameOf, start, onOpen }: RankingWidget & { onOpen: () => void }) {
  const group = rankers.length > 1, whose = (by: { name: string; me: boolean }[]) => group && by.length ? ` for ${nameList(by.map((p) => ({ name: p.me ? 'you' : p.name })))}` : '';
  const rows = TIERS.map((t) => ({ t, shops: inTier(rankers, t) })), used = rows.filter((r) => r.shops.length), letters: Tier[] = [...used, ...rows.filter((r) => !r.shops.length)].slice(0, 3).map((r) => r.t);
  const best = coverShops(rankers, 'all'), said = view === 'numbers' ? best.map((c) => `${nth(c.spot + 1)}${whose(c.by)}: ${nameOf(c.id)}`)
    : rows.filter((r) => letters.includes(r.t)).flatMap((r) => r.shops.map((s) => `In ${r.t}${whose(s.by)}: ${nameOf(s.id)}`));
  return <section aria-label="Ranking" className={`${widget} flex flex-1 flex-col gap-1.5 border-border bg-card`}>
    <div className="flex shrink-0 items-center justify-between gap-1"><h2 className="look-heading truncate text-subheading">Ranking</h2>
      {onView && <div role="radiogroup" aria-label="How to show the ranking" className="flex shrink-0 rounded-md bg-muted p-0.5">{([['tiers', 'S A B', 'S A B C D'], ['numbers', '1 2 3', '1 2 3']] as const).map(([v, text, name]) =>
        <button key={v} type="button" role="radio" aria-checked={view === v} aria-label={name} onClick={() => onView(v)} className={`relative min-h-8 whitespace-nowrap rounded-sm px-2 text-xs font-bold before:absolute before:-inset-y-1.5 before:inset-x-0 ${view === v ? 'bg-ai text-ai-foreground' : 'text-muted-foreground'}`}>{text}</button>)}</div>}</div>
    <button type="button" className="relative min-h-0 flex-1 text-left" onClick={onOpen} aria-label={best.length ? `See the whole ranking. ${said.join(', ')}` : `Ranking. ${start}`}>
      {!best.length ? <span className="absolute inset-0 grid place-content-center justify-items-center gap-1.5 rounded-md border-2 border-dashed border-border p-2 text-center text-small font-semibold text-info"><Crown size={22} aria-hidden />{start}</span>
      : view === 'numbers' ? <span className="absolute inset-0 grid grid-cols-3 gap-1.5">{best.map((c) => <span key={c.id} className="relative min-w-0 overflow-hidden rounded-md"><ShopPicture url={photoOf(c.id)} className="absolute inset-0 rounded-none" />
          <span className="look-heading absolute bottom-1 left-1 inline-flex items-center gap-1 rounded-full bg-card px-1.5 py-0.5 text-small text-card-foreground">{c.spot === 0 ? <Crown size={17} strokeWidth={2.5} className="text-info" /> : nth(c.spot + 1)}{group && c.by.length > 0 && <span className="flex -space-x-1.5">{c.by.slice(0, 2).map((p) => <Face key={p.id} name={p.me ? 'You' : p.name} className="size-5 text-[0.625rem]" />)}</span>}</span></span>)}</span>
      : <span className="absolute inset-0 grid grid-rows-3 gap-1">{rows.filter((r) => letters.includes(r.t)).map(({ t, shops }) => <span key={t} className="flex min-h-0 gap-1.5 overflow-hidden rounded-sm bg-muted">
          <span className={`look-heading grid w-8 shrink-0 place-items-center text-subheading leading-none ${TIER_LOOK[t]}`}>{t}</span>
          {shops.slice(0, 4).map(({ id, by }) => <span key={id} className="relative my-0.5 aspect-square min-h-0 shrink-0 overflow-hidden rounded-sm"><ShopPicture url={photoOf(id)} className="absolute inset-0 rounded-none" />
            {group && <Face name={by[0].me ? 'You' : by[0].name} className="absolute bottom-0 right-0 size-3.5 text-[0.5rem]" />}</span>)}</span>)}</span>}
    </button></section>;
}

/** What was said, on the photo it was said about: the big widget of an album without a ranking. */
function Talk({ count, words, shot, url, onOpen }: { count: number; words: Words[]; shot: Shot | null; url: string | null | undefined; onOpen: () => void }) {
  return <button type="button" className="relative min-w-0 flex-[2_1_0] overflow-hidden rounded-lg bg-ai-soft text-left" aria-label={`Comments, ${count}`} onClick={onOpen}>
    {shot && url && <><Media name={shot.photo} url={url} className="absolute inset-0 size-full object-cover" /><span aria-hidden className="photo-fades absolute inset-0" /></>}
    <span className="photo-chip look-heading absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-body"><MessageCircle size={16} aria-hidden />{count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comments'}</span>
    <span className="absolute inset-x-2 bottom-2 flex flex-col gap-1.5">{words.map((w, i) => <Bubble key={i} {...w} />)}
      {!words.length && <span className="w-fit max-w-full rounded-lg bg-card px-2.5 py-1.5 text-small text-card-foreground">Say something nice</span>}</span></button>;
}

/**
 * An album like a phone's home screen: one big photo, then photos and widgets side by side, all on one screen (founder,
 * 26 Dec 2026). Each opens what it shows; only All photos is a page that scrolls.
 */
export function AlbumHome({ back, title, shots, link, cover, shared, dates, people, ranking, places, comments, said, talk, shopOf, on, bars, add, onAbout, onOptions, onOpen, onRanking, onPlaces, onPhotos, onComments, onWho }: {
  back: ReactNode; title: ReactNode; shots: Shot[]; link: (photo: string) => string | null | undefined;
  /** Without photos: a picture of one of its places. */ cover: string | null;
  /** Left out for someone who isn't in it. */ shared?: boolean; dates: string; people: { id: string; name: string; me: boolean }[];
  /** Off, or nothing to see in it. */ ranking: RankingWidget | null;
  /** Left out when there are none and I can't add one. */ places: string[] | null;
  comments: number; said: { by: string; text: string } | null;
  /** Without a ranking its space is for comments: the photo they are about, and the last two. */ talk: { shot: Shot | null; words: Words[] };
  /** Where a photo is from, and who is on it; null while that isn't known. */ shopOf: (shot: Shot) => string | null | undefined; on: ((shot: Shot) => string[]) | null;
  /** Something to say or to do, in a slim row. */ bars: ReactNode; /** Add photos. */ add: ReactNode;
  onAbout: () => void; onOptions?: () => void; onOpen: (id: string, from: DOMRect) => void; onRanking: () => void; onPlaces: () => void; onPhotos: () => void; onComments: () => void; onWho: () => void;
}) {
  const [hero, ...rest] = shots, others = ranking ? rest : rest.filter((p) => p !== talk.shot), side = others.slice(0, 2), left = others.slice(side.length), chat = !ranking && shots.length > 0;
  // The photos behind "All": ones that aren't on the page yet, if there are any.
  const behind = [...new Set([...left, ...[...shots].reverse()])].slice(0, Math.min(2, shots.length));
  const tile = (p: Shot, className = '') => { const url = link(p.photo), shop = p === hero ? null : shopOf(p), here = p === hero ? [] : people.filter((x) => on?.(p).includes(x.id));
    return <button key={p.id} type="button" className={`relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg bg-muted ${className}`} onClick={(e) => onOpen(p.id, e.currentTarget.getBoundingClientRect())}
      aria-label={`Open cover ${isVideo(p.photo) ? 'video' : 'photo'} ${shots.indexOf(p) + 1}, added by ${p.is_own ? 'you' : p.by_name}`}>{url && <Media name={p.photo} url={url} className="absolute inset-0 size-full object-cover" />}
      {(shop || here.length > 0) && <span aria-hidden className="absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1">{shop ? <VenueLabel name={shop} className="venue-label-small min-w-0" /> : <span />}{here.length > 0 && <span className="shrink-0"><Faces people={here.slice(0, 2)} className="size-6 border text-[0.625rem]" /></span>}</span>}</button>; };
  const all = shots.length > 0 && <button type="button" className="relative grid min-w-0 auto-cols-fr grid-flow-col gap-1 overflow-hidden rounded-lg bg-muted" aria-label={`All photos, ${shots.length}`} onClick={onPhotos}>
          {behind.map((p) => { const url = link(p.photo); return <span key={p.id} className="relative overflow-hidden">{url && <Media name={p.photo} url={url} className="absolute inset-0 size-full object-cover" />}</span>; })}
          <span className="photo-chip absolute inset-y-0 right-0 grid w-1/2 place-items-center text-center text-small font-bold leading-tight">All {shots.length}<br />{shots.length === 1 ? 'photo' : 'photos'}</span></button>;
  const Who = shared ? Users : Lock, n = places?.length ?? 0;
  return <>
    <div className="album-hero relative flex min-h-36 flex-[2.55_1_0] overflow-hidden rounded-b-[1.5rem] bg-ai-soft">
      {hero ? tile(hero, 'rounded-none') : cover && <img src={cover} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}
      <span aria-hidden className="photo-fades pointer-events-none absolute inset-0" />
      <div className="absolute left-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] flex gap-2">{back}
        {onOptions && <button type="button" className="photo-chip grid size-11 place-items-center rounded-full" aria-label="Album options" onClick={onOptions}><MoreHorizontal size={22} aria-hidden /></button>}</div>
      {title}
      <button type="button" className="album-line absolute inset-x-0 bottom-0 flex min-h-12 items-center gap-1.5 px-4 pb-1 text-left text-small font-semibold" aria-label={`About this album. ${shared === undefined ? '' : shared ? 'Shared, ' : 'Private, '}${dates}`} onClick={onAbout}>
        {shared !== undefined && <><Who size={16} aria-hidden /><span>{shared ? 'Shared' : 'Private'} ·</span></>}<span className="min-w-0 flex-1 truncate">{dates}</span>{people.length > 1 && <Faces people={people} className="size-7 text-xs" />}<ChevronRight size={18} className="shrink-0" aria-hidden /></button>
    </div>
    <div className="flex flex-[3_1_0] flex-col gap-2 px-2.5 pt-2">
      {bars}
      {(ranking || chat) && <div className="flex min-h-36 flex-[2_1_0] gap-2">
        {ranking ? <div className="flex min-w-0 flex-[2_1_0]"><Ranking {...ranking} onOpen={onRanking} /></div> : <Talk count={comments} words={talk.words} shot={talk.shot} url={talk.shot && link(talk.shot.photo)} onOpen={onComments} />}
        {side.length > 0 && <div className="flex min-w-0 flex-1 flex-col gap-2">{side.map((p) => tile(p))}</div>}
      </div>}
      {(places || (chat ? on && people.length > 1 : shots.length > 0)) && <div className={`${beside} min-h-20 flex-[1_1_0]`}>
        {chat && on && people.length > 1 && <button type="button" className={`${widget} border-transparent bg-ai-soft`} onClick={onWho} aria-label={`Who is in it. ${people.map((p) => `${p.me ? 'You' : p.name}, ${shots.filter((s) => on(s).includes(p.id)).length}`).join('. ')}`}>
          <span className="look-heading flex items-center gap-1.5 truncate text-subheading"><Users size={17} className="shrink-0 text-ai" aria-hidden />Who is in it</span>
          <span aria-hidden className="mt-1 flex gap-2.5">{people.slice(0, people.length > 4 ? 3 : 4).map((p) => <span key={p.id} className="relative"><Face name={p.me ? 'You' : p.name} className="size-8 text-small" />
            <span className="absolute -bottom-1 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-card px-1 text-xs font-bold tabular-nums text-card-foreground">{shots.filter((s) => on(s).includes(p.id)).length}</span></span>)}
            {people.length > 4 && <span className="grid size-8 place-items-center rounded-full bg-card text-xs font-bold text-card-foreground">+{people.length - 3}</span>}</span></button>}
        {places && <button type="button" className={`${widget} border-transparent bg-info-soft`} aria-label={n ? `Places, ${n}` : 'Add a place'} onClick={onPlaces}><span className="look-heading flex items-center gap-1.5 text-subheading"><MapPin size={17} className="shrink-0 text-info" aria-hidden />{n ? `${n} ${n === 1 ? 'place' : 'places'}` : 'Add a place'}</span>
          <span className="line-clamp-2 text-small leading-snug [overflow-wrap:anywhere]">{!n ? 'Where was this?' : n > 3 ? `${places.slice(0, 2).join(', ')} and ${n - 2} more` : nameList(places.map((name) => ({ name })))}</span></button>}
        {!chat && all}
      </div>}
      <div className={`${beside} min-h-[3.75rem] shrink-0`}>
        {chat ? all : <button type="button" className={`${widget} border-transparent bg-ai-soft py-2`} aria-label={`Comments, ${comments}`} onClick={onComments}><span className="look-heading flex items-center gap-1.5 text-body"><MessageCircle size={17} className="shrink-0 text-ai" aria-hidden />{comments ? `${comments} ${comments === 1 ? 'comment' : 'comments'}` : 'Comments'}</span>
          <span className="block truncate text-small">{said ? <><strong>{said.by.trim().split(/\s+/)[0]}</strong> {said.text}</> : 'Say something nice'}</span></button>}
        {add}</div>
    </div></>;
}
