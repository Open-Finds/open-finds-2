import { useEffect, useState } from 'react';
import { Camera, ImagePlus, RotateCw } from 'lucide-react';
import { useAlbumRecord } from '../lib/albumRecord';
import { useCachedState } from '../lib/cache';
import { localDate } from '../lib/planner';
import { sendPhotosTo } from '../lib/waitingPhotos';
import { fetchAlbumHighlights, fetchReadyPlans, MEMORY_PLACES_MAX, setAlbumPlan, type AlbumHighlight, type MemoryPlace, type Plan, type Rsvp, type Stop } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';
import { AlbumHero } from './AlbumCards';
import { FriendsButton } from './FriendsButton';
import { RankingTile } from './HomeTiles';
import { NewAlbum } from './NewAlbum';

type Start = { title: string; places: MemoryPlace[]; people: string[] };

/** A plan that is over (founder, 26 Dec 2026): its album comes first, or a way to start one with the places and mates already in. */
export function PlanAlbum({ plan, stops, rsvps, userId, onAlbum, onAgain }: {
  plan: Plan; stops: Stop[]; rsvps: Rsvp[]; userId: string; /** Opens an album; Back returns to this plan. */ onAlbum: (id: string) => void;
  /** A new plan with the same places. */ onAgain?: () => void;
}) {
  const { outings, known } = useAlbumRecord(true), album = outings.find((o) => o.planId === plan.id);
  const [highlights, setHighlights] = useCachedState<AlbumHighlight[]>('albums:highlights', []), best = highlights.find((h) => h.post_id === album?.id);
  const list = useFriends(), [friendsOpen, setFriendsOpen] = useState(false), friends = list.friends.filter((f) => f.status === 'accepted');
  const [start, setStart] = useState<Start | null>(null);
  const albumId = album?.id;
  useEffect(() => { if (albumId) fetchAlbumHighlights().then(setHighlights, () => {}); }, [albumId, setHighlights]);
  // The server knows what kind of place each stop is, for a week; after that, or with no answer, what is on this page will do.
  const begin = async () => {
    const ready = (await fetchReadyPlans(localDate()).catch(() => [])).find((p) => p.plan_id === plan.id);
    const came = new Set([plan.owner_id, ...rsvps.filter((r) => r.status === 'in').map((r) => r.auth_uid)]);
    setStart(ready ?? { title: plan.title, people: friends.filter((f) => came.has(f.user_id)).map((f) => f.user_id),
      places: stops.slice(0, MEMORY_PLACES_MAX).map((s) => ({ name: s.name, address: s.address, type: 'activity', lat: null, lon: null, tags: [], photo_url: s.photo_url ?? null })) });
  };
  const again = onAgain && <button type="button" className="btn-outline flex-1 text-info" aria-label={`Go again: plan ${plan.title}`} onClick={onAgain}><RotateCw size={18} aria-hidden />Go again</button>;
  if (!known && !album) return null;
  return <section aria-label="Album" className="mt-3">
    {album ? <>
      <AlbumHero item={album.item} userId={userId} day={`${album.day}T12:00`} best={best} onOpen={() => onAlbum(album.id)} />
      {!!best?.best?.length && <div className="mt-2 grid h-40"><RankingTile ranking={best} title={album.title} size="wide" onOpen={onAlbum} onStart={() => onAlbum(album.id)} /></div>}
      <div className="mt-2 flex gap-2">
        <label className="btn-primary relative flex-1 cursor-pointer focus-within:ring-2 focus-within:ring-ring"><ImagePlus size={18} aria-hidden />Add photos
          <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label={`Add photos to ${album.title}`}
            onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) { sendPhotosTo(album.id, files); onAlbum(album.id); } }} /></label>
        {again}</div>
    </> : <div className="rounded-lg bg-ai-soft p-4">
      <h2 className="flex items-center gap-2 text-subheading"><Camera size={22} className="shrink-0 text-ai" aria-hidden />How was it?</h2>
      <p className="mb-3 mt-1 text-small text-muted-foreground">Put everyone's photos in one album. The places and your friends who came are already in.</p>
      <div className="flex gap-2"><button type="button" className="btn-primary flex-1" onClick={() => void begin()}>Start the album</button>{again}</div>
    </div>}
    {start && <NewAlbum userId={userId} friends={friends} start={start} onBack={() => setStart(null)} onAddFriends={() => setFriendsOpen(true)}
      onMade={(id) => { void setAlbumPlan(id, plan.id).catch(() => {}).then(() => onAlbum(id)); }} />}
    {friendsOpen && <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen}><span /></FriendsButton>}
  </section>;
}
