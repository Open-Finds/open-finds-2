import { useState, type ReactNode } from 'react';
import { Bookmark, CalendarDays, Check, Flag, Images } from 'lucide-react';
import { activityDay, activityVenue, nameList } from '../lib/friendActivity';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import type { News } from '../lib/matesNews';
import { NO_DATE } from '../lib/noDate';
import { isVideo } from '../lib/postPhotos';
import { suburbOf } from '../lib/shortPlace';
import type { AlbumNews, FriendActivity } from '../lib/supabase';
import { categoryOf } from '../lib/taxonomy';
import { usePostPhotos } from '../lib/usePostPhotos';
import type { FeedDoes } from './DiscoverFeed';
import { Bubble } from './Bubble';
import { Face } from './Face';
import { Cover, PhotoTile, RankingTile } from './HomeTiles';
import { MoreMenu } from './MoreMenu';

const first = (name: string) => name.trim().split(/\s+/)[0];
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
/** Photos first: a video's first picture is a black square more often than not. */
const picturesOf = (item: FriendActivity, n: number) => { const all = item.album?.map((p) => p.photo) ?? item.photos ?? []; return [...all.filter((p) => !isVideo(p)), ...all.filter(isVideo)].slice(0, n); };
const FEW = 4;
/** The feed never says which plan an event is, so mine are known by their name and day. */
export const answerKey = (name: string, date: string | null) => `${name.trim().toLowerCase()}|${date ?? ''}`;

/** Who did what and when, over the thing itself. */
function Who({ id, name, did, at, more }: { id?: string; name: string; did: ReactNode; /** Null: a while ago. */ at: string | null; more?: ReactNode }) {
  return <div className="mb-2 flex items-center gap-2.5" data-person={id}><Face name={name} />
    <p className="min-w-0 flex-1 text-small [overflow-wrap:anywhere]"><strong>{name === 'You' ? 'You' : first(name)}</strong> {did}<span className="block text-muted-foreground">{at ? activityDay(at) : 'A while ago'}</span></p>{more}</div>;
}

function Album({ item, me, link, onOpen }: { item: FriendActivity; me: string; link: (photo: string) => string | null | undefined; onOpen: () => void }) {
  const mine = picturesOf(item, 3).map((p) => (isVideo(p) ? null : link(p))), theirs = (item.stops ?? []).flatMap((s) => s.photo_url ?? []);
  const loaded = mine.length ? mine : theirs.slice(0, 3), shown = loaded.length === 2 ? loaded.slice(0, 2) : loaded;
  const photos = item.album?.length ?? item.photos?.length ?? 0, places = item.stops?.length ?? 0, others = (item.people ?? []).map((p) => ({ name: p.id === me ? 'you' : first(p.name) }));
  const about = [photos && count(photos, 'photo'), places && count(places, 'place'), others.length && `with ${others.length > 3 ? `${count(others.length, 'friend')}` : nameList(others)}`].filter(Boolean).join(' · ');
  return <button type="button" onClick={onOpen} aria-label={`Open ${item.title ?? item.name}${about ? `, ${about}` : ''}`} className="album-hero relative block h-[264px] w-full select-none overflow-hidden rounded-lg bg-ai-soft text-left">
    {!shown.length && <span aria-hidden className="absolute inset-x-0 top-20 grid place-items-center text-ai"><Images size={52} strokeWidth={1.5} /></span>}
    {shown.length > 0 && <span aria-hidden className="absolute inset-0 grid gap-0.5" style={{ gridTemplateColumns: shown.length > 1 ? '2fr 1fr' : '1fr', gridTemplateRows: shown.length > 2 ? '1fr 1fr' : '1fr' }}>
      {shown.map((url, i) => <span key={i} className={`relative overflow-hidden bg-muted ${i === 0 && shown.length > 2 ? 'row-span-2' : ''}`}><Cover url={url} /></span>)}</span>}
    {shown.length > 0 && <span aria-hidden className="home-fade absolute inset-0" />}
    <span className={`absolute inset-x-3.5 bottom-3 ${shown.length ? 'album-line' : 'text-foreground'}`}><span className="look-heading line-clamp-2 text-heading [overflow-wrap:anywhere]">{item.title ?? item.name}</span>{about && <span className="line-clamp-2 text-small">{about}</span>}</span>
  </button>;
}

/** A place on its photo, and a bookmark that saves it. */
function Visit({ item, saved, url, onOpen, onSave }: { item: FriendActivity; saved: boolean; url?: string | null; onOpen: () => void; onSave: () => void }) {
  const Icon = CATEGORY_ICONS[categoryOf(item)], line = [suburbOf(item.address), item.rating && `${item.rating}/5`].filter(Boolean).join(' · ');
  return <li className="min-w-0"><PhotoTile className="h-44" name={item.name} label={[item.name, line].filter(Boolean).join(', ')} lines={[line]} plain={!url} icon={<Icon size={44} strokeWidth={1.5} />} onClick={onOpen}
    action={saved ? <span role="img" aria-label={`${item.name} is in your places`} className="photo-round photo-chip absolute right-1.5 top-1.5"><Check size={18} aria-hidden /></span>
      : <button type="button" aria-label={`Save ${item.name}`} onClick={onSave} className="photo-round photo-chip absolute right-1.5 top-1.5 after:absolute after:-inset-1 after:content-['']"><Bookmark size={18} aria-hidden /></button>}><Cover url={url} /></PhotoTile></li>;
}

function OpenEvent({ item, photo, answer, onOpen }: { item: FriendActivity; photo?: string; /** What I said already, if I did. */ answer?: string; onOpen: () => void }) {
  const day = item.event_date && item.event_date !== NO_DATE ? new Date(`${item.event_date}T12:00`) : null, part = (o: Intl.DateTimeFormatOptions) => day!.toLocaleDateString('en-AU', o);
  const said = day ? part({ weekday: 'long', day: 'numeric', month: 'long' }) : 'Day to be decided', mine = answer === 'in' ? "you're going" : answer === 'maybe' ? 'you said maybe' : null,
    ask = item.is_own || mine ? 'See the plan' : 'See the plan and ask to join';
  return <button type="button" onClick={onOpen} aria-label={`${item.name}, ${said}. ${ask}`} className="flex min-h-20 w-full items-center gap-3 rounded-lg bg-ai-soft p-3 text-left text-foreground">
    <span aria-hidden className="grid size-14 shrink-0 place-content-center justify-items-center rounded-md bg-card leading-tight">{day ? <><span className="text-small text-muted-foreground">{part({ month: 'short' })}</span><span className="look-heading text-heading tabular-nums">{day.getDate()}</span></> : <CalendarDays size={24} className="text-ai" />}</span>
    <span className="min-w-0 flex-1"><span className="line-clamp-2 text-label [overflow-wrap:anywhere]">{item.name}</span>
      {/* Back on top because the date was set or moved (bump_changed_plan). */}
      <span className="block text-small text-muted-foreground">{item.body ? `Updated: ${item.body}` : day ? `${part({ weekday: 'long' })} · ${item.is_own ? 'your open event' : mine ?? 'ask to join'}` : said}</span></span>
    {photo && <span aria-hidden className="relative size-14 shrink-0 overflow-hidden rounded-md"><Cover url={photo} /></span>}
  </button>;
}

/** What mates are up to, a card each, newest first (founder, 26 Dec 2026). The thing itself, not a report about it: each opens in one tap. */
export function MatesFeed({ news, me, does, eventPhotos, answers = {}, isSaved, onAlbum }: {
  news: News[]; me: string; does: FeedDoes; eventPhotos: Record<string, string>; /** What I said to an event already, by answerKey. */ answers?: Record<string, string>;
  /** I kept it a moment ago. */ isSaved: (place: { name: string; address: string }) => boolean;
  /** An album from a ranking or a comment, open on that. */ onAlbum: (news: AlbumNews) => void;
}) {
  const [whole, setWhole] = useState<string[]>([]);
  const wanted = [...new Set(news.flatMap((n) => n.kind === 'album' ? picturesOf(n.item, 3) : n.kind === 'visits' ? n.items.flatMap((i) => picturesOf(i, 1)) : n.kind === 'comment' ? n.news.photo ?? [] : []))].filter((p) => !isVideo(p));
  const { links } = usePostPhotos(wanted), link = (photo: string) => links?.[wanted.indexOf(photo)];
  const report = (item: FriendActivity) => <MoreMenu label={`More for ${item.title ?? item.name}`} title={item.title ?? item.name} className="-mr-2" actions={[{ label: 'Report this post', hint: 'We look at it, and your friend is not told', icon: Flag, danger: true, onChoose: () => does.report(item) }]} />;
  const card = (n: News) => {
    if (n.kind === 'album') { const { item } = n;
      return <><Who name={item.display_name} did={item.is_member ? 'added you to an album' : 'shared a new album'} at={n.at} more={report(item)} /><Album item={item} me={me} link={link} onOpen={() => does.open(item)} /></>; }
    if (n.kind === 'visits') { const all = whole.includes(n.id) || n.items.length <= FEW, shown = all ? n.items : n.items.slice(0, FEW), [one] = n.items, only = n.items.length === 1;
      return <><Who name={one.display_name} did={`${n.undated ? 'has been to' : 'went to'} ${only ? one.name : `${n.items.length} places`}`} at={n.undated ? null : n.at} more={only && one.kind === 'post' && report(one)} />
        <ul className="grid grid-cols-2 gap-2 [&>li:last-child:nth-child(odd)]:col-span-2">{shown.map((item) => { const photo = picturesOf(item, 1)[0];
          return <Visit key={item.item_id} item={item} saved={item.is_mine || isSaved(item)} url={(photo && !isVideo(photo) && link(photo)) || item.photo_url} onOpen={() => does.open(item)} onSave={() => does.save(activityVenue(item))} />; })}</ul>
        {only && one.body && <p className="mt-2 line-clamp-3 whitespace-pre-line text-small [overflow-wrap:anywhere]">{one.body}</p>}
        {!all && <button type="button" className="btn-ai-soft btn-sm mt-2 w-full" onClick={() => setWhole((now) => [...now, n.id])}>Show all {n.items.length}</button>}</>; }
    if (n.kind === 'event') { const { item } = n;
      return <><Who name={item.is_own ? 'You' : item.display_name} did="opened an event" at={n.at} /><OpenEvent item={item} photo={eventPhotos[item.item_id]} answer={answers[answerKey(item.name, item.event_date)]} onOpen={() => does.openEvent(item)} /></>; }
    const { news: it } = n, whose = it.maker_id === me ? 'your album' : it.maker_id === it.user_id ? 'their album' : `${first(it.maker)}'s album`;
    if (n.kind === 'ranking') return <><Who name={it.display_name} did={`ranked ${count(it.places, 'place')}`} at={n.at} />
      <div className="grid h-52"><RankingTile page={it.title} title={whose} size="wide" ranking={{ post_id: it.post_id, said_by: null, said: null, tiers: it.tiers, best: it.best }} onOpen={() => onAlbum(it)} onStart={() => onAlbum(it)} /></div></>;
    const url = (it.photo && !isVideo(it.photo) && link(it.photo)) || it.photo_url;
    return <><Who name={it.display_name} did={`commented on ${whose}`} at={n.at} />
      <button type="button" onClick={() => onAlbum(it)} aria-label={`${first(it.display_name)} said: ${it.said}. Open the comments on ${it.title}`} className="album-hero relative block h-44 w-full select-none overflow-hidden rounded-lg bg-ai-soft text-left"><Cover url={url} />{url && <span aria-hidden className="home-fade absolute inset-0" />}
        <span className="absolute inset-x-3.5 bottom-3 block"><Bubble by={it.display_name} text={it.said ?? ''} lines={2} className="mb-2" /><span className={`line-clamp-1 text-label ${url ? 'album-line' : ''}`}>{it.title}</span></span></button></>;
  };
  return <ul aria-label="Your friends" className="mt-5 grid gap-6">{news.map((n) => <li key={n.id} className="min-w-0">{card(n)}</li>)}</ul>;
}
