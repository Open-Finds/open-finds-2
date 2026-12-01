import { brandAssets } from '../lib/brand';
import { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import { latestRun } from '../lib/latestRun';
import { useAuth } from '../context/AuthContext';
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Check,
  X,
  Clock3,
  Share2,
  LayoutDashboard,
  Sparkles,
  Clock,
  FolderOpen,
  Smartphone,
  Loader2,
  RefreshCw,
  Dice5,
  Building2,
  LocateFixed,
  Plus,
  Tag,
  Link2,
  Compass,
  Crown,
  Search,
  CalendarPlus,
} from 'lucide-react';
import { buildInviteMessage, getShareUrl } from '../lib/invite';
import { locateUser } from '../lib/geolocation';
import { navigate } from '../lib/router';
import { HelpTooltip } from '../components/HelpTooltip';
import { AddressInput } from '../components/AddressInput';
import { VenueThumb } from '../components/VenueThumb';
import { CheckItOut } from '../components/CheckItOut';
import { HostBadge } from '../components/Shared';
import { InviteFriendsModal } from '../components/InviteFriendsModal';
import { ShareOnSocialDialog } from '../components/ShareOnSocial';
import {
  fetchRsvps,
  fetchPlan,
  fetchStops,
  createPlan,
  createStops,
  updateStop,
  fetchSavedVenues,
  fetchRecentPlanHistory,
  insertSavedVenue,
  updateSavedVenueCoords,
  sortStops,
  hasPremium,
  recordSponsoredEvents,
  fetchCollections,
  createCollection,
  addVenueToCollection,
  type Collection,
  type SavedVenue,
  type SponsoredVenue,
  type VenueType,
  type Rsvp,
  type Plan,
  type Stop,
} from '../lib/supabase';
import { AppSelect, VenueTypeSelect, TimeSelect } from '../components/ui/select';
import {
  UserFacingError,
  discoverSmartVenueCandidates,
  extractVenuesFromLink,
  type VenueCandidate,
  type ExtractedVenueItem,
} from '../lib/openai';
import { fetchDistanceMatrix, geocodeAddress, type OriginInput } from '../lib/apiKeys';
import { loadPlanDraft, savePlanDraft, clearPlanDraft } from '../lib/draft';
import { findSimilarVenues } from '../lib/venueMatch';
import { DuplicateVenueDialog, type PendingDuplicate } from '../components/DuplicateVenueDialog';
import { TRIPS_ENABLED } from '../lib/features';
import { takeSharedLink } from '../lib/shareTarget';

type Page =
  | 'hero'
  | 'occasion'
  | 'planMyNight'
  | 'randomNight'
  | 'savedVenuesSelect'
  | 'sponsored'
  | 'somethingNew'
  | 'itinerary'
  | 'share';
type Vibe = VenueType;

const VIBE_LABELS: Record<Vibe, { icon: string; label: string }> = {
  food: { icon: '🍔', label: 'Food' },
  bar: { icon: '🍸', label: 'Bar' },
  activity: { icon: '🎯', label: 'Activity' },
  dessert: { icon: '🍰', label: 'Dessert' },
};

/**
 * Picks one venue at random per selected vibe, and reports which vibes had no
 * candidates at all.
 *
 * Previously an empty bucket was skipped in silence: ask for Food + Dessert,
 * get back only Food, and the night is simply one stop shorter with nothing
 * said. The caller uses `missing` to tell the user what could not be filled.
 */
function pickOnePerVibe<T extends { type: Vibe }>(
  candidates: T[],
  vibes: Vibe[]
): { picked: T[]; missing: Vibe[] } {
  const picked: T[] = [];
  const missing: Vibe[] = [];
  for (const vibe of vibes) {
    const options = candidates.filter((c) => c.type === vibe);
    if (options.length > 0) {
      picked.push(options[Math.floor(Math.random() * options.length)]);
    } else {
      missing.push(vibe);
    }
  }
  return { picked, missing };
}

/** "Dessert", or "Activity and Dessert" — for telling the user what is missing. */
function describeVibes(vibes: Vibe[]): string {
  const labels = vibes.map((v) => VIBE_LABELS[v].label);
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** Slider minutes as a limit in seconds. The top stop (240+) means any distance. */
function maxTravelSeconds(minutes: number): number {
  return minutes >= 240 ? Infinity : minutes * 60;
}

const VIBE_DEFAULT_TIMES: Record<Vibe, string> = {
  food: '18:30',
  bar: '21:00',
  activity: '20:30',
  dessert: '22:00',
};

const DIETARY_OPTIONS: { key: string; label: string }[] = [
  { key: 'vegetarian', label: 'Veggie' },
  { key: 'vegan', label: 'Vegan' },
  { key: 'gluten-free', label: 'GF' },
  { key: 'halal', label: 'Halal' },
  { key: 'kosher', label: 'Kosher' },
  { key: 'dairy-free', label: 'Dairy-Free' },
  { key: 'nut-allergy', label: 'Nut-Free' },
  { key: 'egg-free', label: 'Egg-Free' },
  { key: 'soy-allergy', label: 'Soy-Free' },
  { key: 'shellfish-allergy', label: 'No Shellfish' },
  { key: 'pescatarian', label: 'Pescatarian' },
];

/* Pin-and-orbit mark (public/the-unsaved-mark.png) */
function Logo({ size = 96 }: { size?: number }) {
  return (
    <img
      src={brandAssets.mark}
      width={size}
      height={size}
      alt=""
    />
  );
}

// Opened by few, so it downloads only when Sponsored Venues is.
const SponsoredVenuePicker = lazy(() => import('../components/SponsoredVenues').then((m) => ({ default: m.SponsoredVenuePicker })));

const NEW_COLLECTION = '__new';

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Back"
      className="absolute left-3 top-3 flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted active:scale-95"
    >
      <ChevronLeft size={28} strokeWidth={2.5} />
    </button>
  );
}

function NextButton({
  onClick,
  disabled,
  label = 'Next',
}: {
  onClick: () => void;
  disabled: boolean;
  label?: string;
}) {
  return (
    <div className="fixed bottom-24 left-1/2 z-50 flex w-full max-w-2xl -translate-x-1/2 justify-center px-6 lg:bottom-8 lg:left-64 lg:right-0 lg:mx-auto lg:translate-x-0">
      <button
        onClick={onClick}
        disabled={disabled}
        className="btn-primary btn-lg w-full shadow-2"
      >
        {label} {!disabled && <ChevronRight size={20} />}
      </button>
    </div>
  );
}

/* Travel time slider with tick marks */
function TravelSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const ticks = [0, 30, 60, 90, 120, 180, 240];
  return (
    <div className="mt-2">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">Travel time?</span>
        <span className="flex items-center gap-1 text-sm font-bold text-foreground">
          <Clock size={14} /> {value >= 240 ? '240+ min' : `${value} min`}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={240}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider-primary w-full"
      />
      <div className="mt-2 flex justify-between px-0.5">
        {ticks.map((t) => (
          <span
            key={t}
            className={`text-xs ${value >= t ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            {t === 240 ? '240+' : t}
          </span>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Max drive from your starting point</p>
    </div>
  );
}

export function HomePage({
  onNavigateToDashboard,
  editPlanId,
  onCancelEdit,
}: {
  onNavigateToDashboard: (planId: string) => void;
  editPlanId?: string | null;
  onCancelEdit?: () => void;
}) {
  const [page, setPage] = useState<Page>('hero');
  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [selectedVibes, setSelectedVibes] = useState<Vibe[]>([]);
  const [location, setLocation] = useState('');
  const [originCoord, setOriginCoord] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [travelTime, setTravelTime] = useState(30);
  const [stopTimes, setStopTimes] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<Plan | null>(null);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [savedDiscoveredIds, setSavedDiscoveredIds] = useState<Set<string>>(new Set());
  const [savingDiscoveredId, setSavingDiscoveredId] = useState<string | null>(null);
  const [existingStops, setExistingStops] = useState<Stop[]>([]);

  const [discoveredVenues, setDiscoveredVenues] = useState<VenueCandidate[]>([]);
  const [randomNightLoading, setRandomNightLoading] = useState(false);
  const [randomNightError, setRandomNightError] = useState<string | null>(null);
  const [newNightLoading, setNewNightLoading] = useState(false);
  const [newNightError, setNewNightError] = useState<string | null>(null);
  const [newNightDistanceLoading, setNewNightDistanceLoading] = useState(false);
  const [newNightTravelTimes, setNewNightTravelTimes] = useState<Record<string, string | null>>({});
  const [savedVenueList, setSavedVenueList] = useState<SavedVenue[]>([]);
  const [savedVenueListLoading, setSavedVenueListLoading] = useState(false);
  const [savedVenueSelectedIds, setSavedVenueSelectedIds] = useState<Set<string>>(new Set());
  const [savedVenueSearch, setSavedVenueSearch] = useState('');
  const [sponsoredPicked, setSponsoredPicked] = useState<SponsoredVenue[]>([]);
  const { displayName, dietaryPreferences, subscriptionTier, premiumUnlocked } = useAuth();
  const [adHocDietaryFilters, setAdHocDietaryFilters] = useState<Set<string>>(new Set());

  // Inline venue form state (link extract + manual entry)
  const [qaName, setQaName] = useState('');
  const [qaAddress, setQaAddress] = useState('');
  const [qaType, setQaType] = useState<VenueType>('food');
  const [qaTags, setQaTags] = useState<string[]>([]);
  const [qaTagInput, setQaTagInput] = useState('');
  // The id of one of the user's collections, NEW_COLLECTION, or '' for none.
  const [qaCollection, setQaCollection] = useState('');
  const [qaNewCollection, setQaNewCollection] = useState('');
  const [qaCollections, setQaCollections] = useState<Collection[]>([]);
  const [qaSaving, setQaSaving] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaSaved, setQaSaved] = useState(false);
  const [qaLinkInput, setQaLinkInput] = useState('');
  const [qaExtracting, setQaExtracting] = useState(false);
  const [qaExtractedItems, setQaExtractedItems] = useState<ExtractedVenueItem[]>([]);
  const [qaSelectedItems, setQaSelectedItems] = useState<Set<number>>(new Set());
  const [qaSavingMulti, setQaSavingMulti] = useState(false);
  const [qaExtractedCoords, setQaExtractedCoords] = useState<{ lat: number; lon: number } | null>(null);

  /* ── Draft persistence ──────────────────────────────────────────
     Backgrounding the browser (which "Check it out" forces by opening
     Instagram) can evict the tab on iOS, reloading the page and wiping every
     piece of wizard state above. Save the user-entered parts and resume. */
  const hydrated = useRef(false);
  // Only the newest link lookup may fill the form (see latestRun), and the link whose venues fill it now.
  const qaRuns = useRef(latestRun()).current;
  const qaFilledFrom = useRef<string | null>(null);

  /* ── Duplicate guard (same pattern as the Venues page) ──
     The wizard doesn't hold the user's venue list, so the check reads it
     fresh; it's RLS-scoped to the caller and cheap. */
  const [dupPending, setDupPending] = useState<PendingDuplicate[] | null>(null);
  const [dupProceed, setDupProceed] = useState<{ all: () => void; newOnly?: () => void } | null>(null);
  const closeDup = () => { setDupPending(null); setDupProceed(null); };

  useEffect(() => {
    if (editPlanId) { hydrated.current = true; return; }
    const d = loadPlanDraft();
    if (d) {
      setPage(d.page as Page);
      setEventName(d.eventName);
      setEventDate(d.eventDate);
      setSelectedVibes(d.selectedVibes as Vibe[]);
      setLocation(d.location);
      setOriginCoord(d.originCoord);
      setTravelTime(d.travelTime);
      setStopTimes(d.stopTimes);
      setDiscoveredVenues(d.discoveredVenues as VenueCandidate[]);
      setSavedVenueSelectedIds(new Set(d.savedVenueSelectedIds));
      setAdHocDietaryFilters(new Set(d.adHocDietaryFilters));
      setQaName(d.qa.name);
      setQaAddress(d.qa.address);
      setQaType(d.qa.type as VenueType);
      setQaTags(d.qa.tags);
      setQaCollection(d.qa.collection);
      // A created plan is re-fetched rather than trusted from storage, so the
      // itinerary and RSVP list reflect what is actually in the database.
      if (d.planId) {
        fetchPlan(d.planId)
          .then(async (p) => {
            if (!p) return;
            setPlan(p);
            const stops = await fetchStops(p.id);
            setExistingStops(sortStops(stops));
            refreshRsvps(p.id);
          })
          .catch(() => { /* plan gone — draft page still shows the inputs */ });
      }
    }
    hydrated.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editPlanId]);

  useEffect(() => {
    if (!hydrated.current || editPlanId) return;
    if (page === 'hero') { clearPlanDraft(); return; }
    savePlanDraft({
      page,
      eventName,
      eventDate,
      selectedVibes,
      location,
      originCoord,
      travelTime,
      stopTimes,
      planId: plan?.id ?? null,
      discoveredVenues,
      savedVenueSelectedIds: Array.from(savedVenueSelectedIds),
      adHocDietaryFilters: Array.from(adHocDietaryFilters),
      qa: { name: qaName, address: qaAddress, type: qaType, tags: qaTags, collection: qaCollection },
    });
  }, [
    editPlanId, page, eventName, eventDate, selectedVibes, location, originCoord, travelTime,
    stopTimes, plan, discoveredVenues, savedVenueSelectedIds, adHocDietaryFilters,
    qaName, qaAddress, qaType, qaTags, qaCollection,
  ]);

  const qaAddTag = () => {
    const tag = qaTagInput.trim().toLowerCase();
    if (!tag || qaTags.includes(tag)) {
      setQaTagInput('');
      return;
    }
    setQaTags([...qaTags, tag]);
    setQaTagInput('');
  };

  const qaRemoveTag = (tag: string) => {
    setQaTags(qaTags.filter((t) => t !== tag));
  };

  // The collections to pick from when saving a venue.
  useEffect(() => {
    if (page !== 'hero') return;
    fetchCollections().then(setQaCollections, () => {});
  }, [page]);

  const qaResetForm = () => {
    setQaName('');
    setQaAddress('');
    setQaType('food');
    setQaTags([]);
    setQaTagInput('');
    setQaCollection('');
    setQaNewCollection('');
    setQaLinkInput('');
    setQaExtractedItems([]);
    setQaSelectedItems(new Set());
    setQaExtractedCoords(null);
    setQaError(null);
    qaRuns.cancel();
    qaFilledFrom.current = null;
  };

  // `shared`: a link that came in through the share menu, before it's in state.
  const qaHandleExtract = async (shared?: string) => {
    const link = (shared ?? qaLinkInput).trim();
    if (!link) {
      setQaError('Paste a link first.');
      return;
    }
    const run = qaRuns.start();
    setQaExtracting(true);
    setQaError(null);
    // Nothing from an earlier link stays on screen while this one is read.
    setQaExtractedItems([]);
    setQaSelectedItems(new Set());
    setQaExtractedCoords(null);
    if (qaFilledFrom.current) {
      setQaName('');
      setQaAddress('');
      setQaType('food');
      setQaTags([]);
      qaFilledFrom.current = null;
    }
    try {
      const items = await extractVenuesFromLink(link);
      if (!qaRuns.isLatest(run)) return;
      qaFilledFrom.current = link;
      if (items.length === 0) {
        setQaError("Couldn't extract venue details from this link. Try pasting the venue's official page instead, or enter the details manually below.");
      } else if (items.length === 1) {
        const v = items[0];
        setQaName(v.name);
        setQaAddress(v.address);
        setQaType(v.type);
        setQaTags(v.tags ?? []);
        if (v.lat != null && v.lon != null) setQaExtractedCoords({ lat: v.lat, lon: v.lon });
      } else {
        setQaExtractedItems(items);
        setQaSelectedItems(new Set(items.map((_, i) => i)));
      }
    } catch (e) {
      if (!qaRuns.isLatest(run)) return;
      setQaError(e instanceof UserFacingError ? e.message : "Couldn't extract venue. Please enter details manually below.");
    } finally {
      if (qaRuns.isLatest(run)) setQaExtracting(false);
    }
  };

  /** A different link in the box: the venues found for the old one (and any lookup still running) are dropped. */
  const qaChangeLink = (value: string) => {
    setQaLinkInput(value);
    if (value.trim() === qaLinkInput.trim()) return;
    qaRuns.cancel();
    setQaExtracting(false);
    setQaExtractedItems([]);
    setQaSelectedItems(new Set());
    if (qaFilledFrom.current) {
      setQaName('');
      setQaAddress('');
      setQaType('food');
      setQaTags([]);
      setQaExtractedCoords(null);
      qaFilledFrom.current = null;
    }
  };

  // Shared into the app from Instagram, TikTok or Maps: straight to the start
  // screen with the link in the box, and find the venue without a tap.
  useEffect(() => {
    if (editPlanId) return;
    const shared = takeSharedLink();
    if (!shared) return;
    setPage('hero');
    setQaLinkInput(shared);
    void qaHandleExtract(shared);
    window.setTimeout(() => document.querySelector('[data-tour="save-venue"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const qaToggleItem = (idx: number) => {
    setQaSelectedItems((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const qaHandleSaveMulti = async () => {
    const picked = qaExtractedItems.filter((_, i) => qaSelectedItems.has(i));
    if (picked.length === 0) {
      setQaError('Select at least one venue to save.');
      return;
    }
    const link = qaLinkInput.trim() || null;
    const existing = await fetchSavedVenues().catch(() => []);
    const flagged: PendingDuplicate[] = [];
    const clean: typeof picked = [];
    for (const item of picked) {
      const matches = findSimilarVenues({ name: item.name, address: item.address, link, lat: item.lat, lon: item.lon }, existing);
      if (matches.length > 0) flagged.push({ candidate: { name: item.name, address: item.address, link }, matches });
      else clean.push(item);
    }
    if (flagged.length > 0) {
      setDupPending(flagged);
      setDupProceed({
        all: () => { closeDup(); void qaPerformSaveMulti(picked); },
        newOnly: clean.length > 0 ? () => { closeDup(); void qaPerformSaveMulti(clean); } : undefined,
      });
      return;
    }
    await qaPerformSaveMulti(picked);
  };

  const qaPerformSaveMulti = async (picked: ExtractedVenueItem[]) => {
    setQaSavingMulti(true);
    setQaError(null);
    try {
      for (const item of picked) {
        const saved = await insertSavedVenue({
          name: item.name,
          address: item.address,
          type: item.type,
          link: qaLinkInput.trim() || null,
          lat: item.lat ?? null,
          lon: item.lon ?? null,
          tags: item.tags ?? [],
        });
        if (item.lat == null || item.lon == null) {
          const coords = await geocodeAddress(item.address);
          if (coords) await updateSavedVenueCoords(saved.id, coords.lat, coords.lon);
        }
      }
      setQaSaved(true);
      setQaExtractedItems([]);
      setQaSelectedItems(new Set());
      setQaLinkInput('');
      setTimeout(() => setQaSaved(false), 2500);
    } catch (e) {
      setQaError(e instanceof Error ? e.message : 'Failed to save venues');
    } finally {
      setQaSavingMulti(false);
    }
  };

  const handleQuickAddSave = async () => {
    if (!qaName.trim() || !qaAddress.trim()) {
      setQaError('Name and address are required.');
      return;
    }
    const candidate = {
      name: qaName.trim(), address: qaAddress.trim(), link: qaLinkInput.trim() || null,
      lat: qaExtractedCoords?.lat ?? null, lon: qaExtractedCoords?.lon ?? null,
    };
    const existing = await fetchSavedVenues().catch(() => []);
    const matches = findSimilarVenues(candidate, existing);
    if (matches.length > 0) {
      setDupPending([{ candidate, matches }]);
      setDupProceed({ all: () => { closeDup(); void performQuickAddSave(); } });
      return;
    }
    await performQuickAddSave();
  };

  const performQuickAddSave = async () => {
    setQaSaving(true);
    setQaError(null);
    try {
      const saved = await insertSavedVenue({
        name: qaName.trim(),
        address: qaAddress.trim(),
        type: qaType,
        link: qaLinkInput.trim() || null,
        lat: qaExtractedCoords?.lat ?? null,
        lon: qaExtractedCoords?.lon ?? null,
        tags: qaTags,
      });
      // Into the chosen collection, or a new one made here.
      let collectionId = qaCollections.some((c) => c.id === qaCollection) ? qaCollection : null;
      if (qaCollection === NEW_COLLECTION && qaNewCollection.trim()) {
        const created = await createCollection(qaNewCollection.trim());
        setQaCollections((prev) => [created, ...prev]);
        collectionId = created.id;
      }
      if (collectionId) await addVenueToCollection(collectionId, saved.id);
      if (!qaExtractedCoords) {
        const coords = await geocodeAddress(qaAddress.trim());
        if (coords) await updateSavedVenueCoords(saved.id, coords.lat, coords.lon);
      }
      setQaSaved(true);
      qaResetForm();
      setQaExtractedCoords(null);
      setTimeout(() => setQaSaved(false), 2500);
    } catch {
      setQaError('Failed to save venue');
    } finally {
      setQaSaving(false);
    }
  };

  // Load existing plan data when editing
  useEffect(() => {
    if (!editPlanId) return;
    let cancelled = false;
    setLoadingEdit(true);
    (async () => {
      try {
        const [existingPlan, stops] = await Promise.all([
          fetchPlan(editPlanId),
          fetchStops(editPlanId),
        ]);
        if (cancelled || !existingPlan) return;
        setPlan(existingPlan);
        setEventName(existingPlan.title);
        setEventDate(existingPlan.date);
        setLocation(existingPlan.location ?? '');
        const vibes = (existingPlan.type || '')
          .split(',')
          .filter(Boolean) as Vibe[];
        setSelectedVibes(vibes);
        setExistingStops(sortStops(stops));
        const times: Record<string, string> = {};
        for (const s of stops) {
          times[`${s.name}-${s.address}`] = s.time;
        }
        setStopTimes(times);
        setPage('itinerary');
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setLoadingEdit(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editPlanId]);

  const toggleVibe = (vibe: Vibe) => {
    setSelectedVibes((prev) => {
      if (prev.includes(vibe)) return prev.filter((v) => v !== vibe);
      if (prev.length >= 3) return prev;
      return [...prev, vibe];
    });
  };

  // Build itinerary: once a plan exists (new or edit), use database stops so times
  // persist; otherwise use selected saved venues or discovered venues for the preview.
  const itinerary = (() => {
    let items;
    if (plan && existingStops.length > 0) {
      items = existingStops.map((s) => ({
        vibe: 'food' as Vibe,
        name: s.name,
        address: s.address,
        vibe_link: s.vibe_link,
        time: stopTimes[`${s.name}-${s.address}`] ?? s.time,
        stopId: s.id,
      }));
    } else {
      items = discoveredVenues.map((dv) => ({
        vibe: dv.type as Vibe,
        name: dv.name,
        address: dv.address,
        vibe_link: dv.vibe_link,
        time: stopTimes[`${dv.name}-${dv.address}`] ?? VIBE_DEFAULT_TIMES[dv.type as Vibe] ?? '19:00',
        stopId: undefined as string | undefined,
      }));
    }
    return [...items].sort((a, b) => a.time.localeCompare(b.time));
  })();



  const loadSavedVenuesForSelect = useCallback(async () => {
    setSavedVenueListLoading(true);
    try {
      const data = await fetchSavedVenues();
      setSavedVenueList(data);
    } catch {
      /* ignore */
    } finally {
      setSavedVenueListLoading(false);
    }
  }, []);

  const refreshRsvps = useCallback(async (pid: string) => {
    try {
      setRsvps(await fetchRsvps(pid));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (page === 'savedVenuesSelect') {
      setSavedVenueSelectedIds(new Set());
      loadSavedVenuesForSelect();
    }
  }, [page, loadSavedVenuesForSelect]);

  /** Makes the plan and opens its itinerary; returns its id, or null if it didn't work. */
  const buildAndCreatePlan = async (
    venues: { name: string; address: string; type: VenueType; vibe_link: string | null; venue_partner_id?: string }[]
  ): Promise<string | null> => {
    if (creating || venues.length === 0) return null;
    setCreating(true);
    setCreateError(null);
    try {
      const stopsData = venues.map((v, i) => ({
        name: v.name,
        address: v.address,
        time: VIBE_DEFAULT_TIMES[v.type as Vibe] ?? '19:00',
        vibe_link: v.vibe_link,
        sort_order: i,
        // So the "How was it?" reminder and review button know the venue.
        ...(v.venue_partner_id ? { venue_partner_id: v.venue_partner_id } : {}),
      }));
      const newPlan = await createPlan({
        title: eventName || 'Night Out',
        date: eventDate,
        host_name: displayName || 'You',
        // No silent default: a plan with no typed location gets the GPS
        // origin if there is one, else null. 'Melbourne' used to be hardcoded
        // here, which is why every plan without a location said Melbourne.
        location: location.trim()
          || (originCoord ? `${originCoord.lat.toFixed(4)}, ${originCoord.lon.toFixed(4)}` : null),
        type: selectedVibes.join(','),
        status: 'active',
      });
      await createStops(newPlan.id, stopsData);
      setPlan(newPlan);
      const created = await fetchStops(newPlan.id);
      setExistingStops(sortStops(created));
      const times: Record<string, string> = {};
      for (const s of created) times[`${s.name}-${s.address}`] = s.time;
      setStopTimes(times);
      refreshRsvps(newPlan.id);
      setPage('itinerary');
      return newPlan.id;
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Something went wrong creating your plan. Check your connection and try again.');
      return null;
    } finally {
      setCreating(false);
    }
  };

  const handleSaveDiscoveredVenue = async (v: VenueCandidate) => {
    const key = `${v.name}|${v.address}`;
    if (savedDiscoveredIds.has(key) || savingDiscoveredId) return;
    const existing = await fetchSavedVenues().catch(() => []);
    const matches = findSimilarVenues({ name: v.name, address: v.address, link: v.vibe_link }, existing);
    if (matches.length > 0) {
      setDupPending([{ candidate: { name: v.name, address: v.address, link: v.vibe_link }, matches }]);
      setDupProceed({ all: () => { closeDup(); void performSaveDiscoveredVenue(v); } });
      return;
    }
    await performSaveDiscoveredVenue(v);
  };

  const performSaveDiscoveredVenue = async (v: VenueCandidate) => {
    const key = `${v.name}|${v.address}`;
    setSavingDiscoveredId(key);
    try {
      const saved = await insertSavedVenue({
        name: v.name,
        address: v.address,
        type: v.type,
        link: v.vibe_link,
        lat: null,
        lon: null,
        tags: [],
      });
      const coords = await geocodeAddress(v.address);
      if (coords) await updateSavedVenueCoords(saved.id, coords.lat, coords.lon);
      setSavedDiscoveredIds((prev) => new Set(prev).add(key));
    } catch {
      /* ignore — user can retry */
    } finally {
      setSavingDiscoveredId(null);
    }
  };

  const googleMapsUrl = (name: string, address: string) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}`;

  const effectiveOrigin: OriginInput | null = originCoord ?? (location.trim() || null);

  const handleUseMyLocation = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      setOriginCoord(await locateUser());
      setLocation('');
    } catch (e) {
      setLocationError(e instanceof Error ? e.message : 'Could not get your location. Enter a suburb or postcode instead.');
    } finally {
      setLocating(false);
    }
  };

  const handleRandomNight = async () => {
    if (randomNightLoading) return;
    if (selectedVibes.length === 0 || !effectiveOrigin) return;
    setRandomNightLoading(true);
    setRandomNightError(null);
    try {
      const allSaved = await fetchSavedVenues();
      if (allSaved.length === 0) {
        setRandomNightError("You don't have any saved venues yet. Try 'Something New' instead!");
        return;
      }
      const matching = allSaved.filter((v) => selectedVibes.includes(v.type as Vibe));
      if (matching.length === 0) {
        setRandomNightError(`No saved venues match your selected vibes. Try 'Something New' instead!`);
        return;
      }
      // Saved coordinates skip a geocode per venue on every request.
      const destinations = matching.map((v) =>
        v.lat != null && v.lon != null ? { address: v.address, lat: v.lat, lon: v.lon } : v.address
      );
      const distances = await fetchDistanceMatrix(effectiveOrigin, destinations);
      if (!distances || distances.every((d) => d.error)) {
        setRandomNightError("Couldn't check travel times. Please try again.");
        return;
      }
      // Keep the coordinates that were looked up, so next time they're free.
      distances.forEach((d, i) => {
        const v = matching[i];
        if ((v.lat == null || v.lon == null) && d.lat != null && d.lon != null) {
          updateSavedVenueCoords(v.id, d.lat, d.lon).catch(() => { /* best effort */ });
        }
      });
      const limit = maxTravelSeconds(travelTime);
      const filtered = matching.filter((_, i) => {
        const d = distances[i];
        return d && d.durationSeconds !== null && !d.error && d.durationSeconds <= limit;
      });
      if (filtered.length === 0) {
        setRandomNightError(`No saved venues within ${travelTime} min. Try increasing your travel time or try 'Something New'.`);
        return;
      }
      const { picked, missing } = pickOnePerVibe(filtered, selectedVibes);
      if (picked.length === 0) {
        setRandomNightError('No venues found. Try different vibes or location.');
        return;
      }
      if (missing.length > 0) {
        setRandomNightError(
          `You have no saved ${describeVibes(missing)} venues within ${travelTime} min. Building the night without it.`
        );
      }
      await buildAndCreatePlan(picked.map((v) => ({ name: v.name, address: v.address, type: v.type, vibe_link: v.link })));
    } catch (e) {
      setRandomNightError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setRandomNightLoading(false);
    }
  };

  const handleDiscoverNew = async () => {
    if (newNightLoading) return;
    if (selectedVibes.length === 0 || !effectiveOrigin) return;
    setNewNightLoading(true);
    setNewNightError(null);
    setDiscoveredVenues([]);
    setNewNightTravelTimes({});
    try {
      // Saved venues say what they like; plan history says what they do.
      // History failing to load must never block discovery.
      const [allSaved, history] = await Promise.all([
        fetchSavedVenues(),
        fetchRecentPlanHistory().catch(() => []),
      ]);
      const combinedDietary = Array.from(new Set([...dietaryPreferences, ...adHocDietaryFilters]));
      const candidates = await discoverSmartVenueCandidates(
        selectedVibes,
        effectiveOrigin,
        allSaved,
        travelTime,
        combinedDietary.length > 0 ? combinedDietary : undefined,
        history
      );
      if (candidates.length === 0) {
        setNewNightError('No venues found. Try a different suburb or postcode.');
        return;
      }

      // The AI is only told the travel time; measure it, and keep the venues
      // that are actually within it.
      const near = typeof effectiveOrigin === 'string' ? effectiveOrigin : 'you';
      setNewNightDistanceLoading(true);
      const distances = await fetchDistanceMatrix(effectiveOrigin, candidates.map((c) => c.address))
        .finally(() => setNewNightDistanceLoading(false));
      let pool = candidates;
      let note: string | null = null;
      if (distances && !distances.every((d) => d.error)) {
        const limit = maxTravelSeconds(travelTime);
        const times: Record<string, string | null> = {};
        candidates.forEach((c, i) => { times[c.name] = distances[i]?.durationText ?? null; });
        setNewNightTravelTimes(times);
        pool = candidates.filter((_, i) => {
          const d = distances[i];
          return d && !d.error && d.durationSeconds !== null && d.durationSeconds <= limit;
        });
        if (pool.length === 0) {
          setNewNightError(`Nothing we found is within ${travelTime} min of ${near}. Try a longer travel time.`);
          return;
        }
      } else {
        // Without travel times, still show the night rather than nothing.
        note = "Couldn't check travel times, so some of these may be further away.";
      }

      // Pick one random venue per selected vibe from what's left
      const { picked, missing } = pickOnePerVibe(pool, selectedVibes);
      if (picked.length === 0) {
        setNewNightError('No venues found. Try different vibes or location.');
        return;
      }
      if (missing.length > 0) {
        // Say which vibe could not be filled instead of quietly returning a
        // shorter night than was asked for.
        note = `Couldn't find anything for ${describeVibes(missing)} within ${travelTime} min of ${near}. Showing the rest — try a longer travel time or a different area.`;
      }
      if (note) setNewNightError(note);
      setDiscoveredVenues(picked);
    } catch (e) {
      setNewNightError(e instanceof Error ? e.message : 'Something went wrong discovering venues.');
    } finally {
      setNewNightLoading(false);
    }
  };

  const shareUrl = plan && !plan.canceled ? getShareUrl(plan.id) : '';

  // Mounted on every page that can save a venue. Radix portals it to <body>,
  // so its position in the tree doesn't matter — only that it's rendered.
  const dupDialog = (
    <DuplicateVenueDialog
      pending={dupPending}
      onAddAnyway={() => dupProceed?.all()}
      onSkipDuplicates={dupProceed?.newOnly}
      onCancel={closeDup}
    />
  );

  /* ── PAGE: HERO ── */
  if (page === 'hero') {
    return (
      <div className="relative flex min-h-screen flex-col items-center overflow-y-auto bg-background px-6 pb-28 pt-16 text-center">
        {dupDialog}
        <div className="relative z-10 flex w-full max-w-md flex-col items-center">
          <Logo size={88} />
          <h1 className="mt-4 text-display text-foreground">The Unsaved</h1>
          <p className="mt-2 text-body text-muted-foreground">Turn reels into real life!</p>

          {/* Primary actions — inline so they never cover the form below */}
          <div className="mt-6 flex w-full flex-col gap-3">
            <button
              data-tour="plan-night"
              onClick={() => setPage('occasion')}
              className="btn-brand btn-lg w-full"
            >
              <CalendarPlus size={20} /> Start Planning
            </button>
            {TRIPS_ENABLED && <button
              // Trips are Premium; without it, the button shows the plans.
              onClick={() => navigate(hasPremium(subscriptionTier, premiumUnlocked) ? '/trip-setup' : '/subscription')}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md border-2 border-input bg-background px-6 py-3 text-base font-medium text-foreground transition-all duration-200 active:scale-[0.98] hover:border-input hover:bg-muted"
            >
              <Compass size={20} /> Plan a Trip
              <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-primary-soft-foreground">
                <Crown size={10} /> Premium
              </span>
            </button>}
          </div>

          {qaSaved && (
            <div className="mt-5 flex w-full items-center justify-center gap-2 rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm font-medium text-success animate-fade-in">
              <Check size={18} /> Venue saved! Find it in your Venues tab.
            </div>
          )}

          {/* Link extraction bar */}
          <div data-tour="save-venue" className="mt-6 w-full rounded-lg border border-border bg-card p-5 text-left">
            {qaError && (
              <p className="mb-4 rounded-lg border border-destructive-text/30 bg-destructive-soft px-3 py-2 text-xs text-destructive-text">
                {qaError}
              </p>
            )}
            <label className="mb-2 block text-sm font-medium text-muted-foreground">
              Paste a link to extract venue details
            </label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input
                type="url"
                value={qaLinkInput}
                onChange={(e) => qaChangeLink(e.target.value)}
                placeholder="https://instagram.com/..."
                className="w-full rounded-md border border-input bg-card dark:bg-background py-3 pl-12 pr-4 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </div>
            <button
              onClick={() => void qaHandleExtract()}
              disabled={qaExtracting}
              className="btn-ai mt-3 w-full"
            >
              {qaExtracting ? (
                <><Loader2 size={18} className="animate-spin" /> Extracting...</>
              ) : (
                <><Sparkles size={18} /> Extract Venue</>
              )}
            </button>
          </div>

          {/* Multi-venue extraction results */}
          {qaExtractedItems.length > 1 && (
            <div className="mt-3 w-full rounded-lg border border-border bg-card p-4 text-left">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">
                  {qaExtractedItems.length} venues found
                </p>
                <span className="text-xs text-muted-foreground">Tap to select</span>
              </div>
              <div className="space-y-2">
                {qaExtractedItems.map((item, idx) => {
                  const isSelected = qaSelectedItems.has(idx);
                  return (
                    <button
                      key={idx}
                      onClick={() => qaToggleItem(idx)}
                      className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-all active:scale-[0.98] ${
                        isSelected ? 'border-primary bg-primary-soft' : 'border-border bg-background opacity-60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{item.address}</p>
                      </div>
                      <div className={`flex h-5 w-5 items-center justify-center rounded border transition-all ${
                        isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-transparent'
                      }`}>
                        {isSelected && <Check size={14} strokeWidth={3} />}
                      </div>
                    </button>
                  );
                })}
              </div>
              <button
                onClick={qaHandleSaveMulti}
                disabled={qaSavingMulti || qaSelectedItems.size === 0}
                className="btn-primary mt-4 w-full"
              >
                {qaSavingMulti ? (
                  <><Loader2 size={18} className="animate-spin" /> Saving...</>
                ) : (
                  <>Save {qaSelectedItems.size > 0 ? qaSelectedItems.size : ''} Venue{qaSelectedItems.size === 1 ? '' : 's'}</>
                )}
              </button>
            </div>
          )}

          {/* Manual entry form — only when not showing multi-venue results */}
          {qaExtractedItems.length <= 1 && (
            <div className="mt-3 w-full rounded-lg border border-border bg-card p-5 text-left">
              <div className="mb-3">
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Venue name</label>
                <input
                  type="text"
                  value={qaName}
                  onChange={(e) => setQaName(e.target.value)}
                  placeholder="e.g. Brazico Churrasco"
                  className="w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
              <div className="mb-3">
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Venue address</label>
                <AddressInput
                  value={qaAddress}
                  // A retyped address is somewhere else: its old coordinates go.
                  onChange={(v) => { setQaAddress(v); setQaExtractedCoords(null); }}
                  onPlace={(place) => {
                    // Picked a venue by name: fill its name too, and keep its exact spot.
                    if (place.name) setQaName((n) => n.trim() || place.name!);
                    if (place.lat != null && place.lon != null) setQaExtractedCoords({ lat: place.lat, lon: place.lon });
                  }}
                  placeholder="Start typing an address or venue"
                  ariaLabel="Venue address"
                  near={originCoord}
                  className="w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
              <div className="mb-3">
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Type</label>
                <VenueTypeSelect value={qaType} onChange={setQaType} />
              </div>
              <div className="mb-3">
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">
                  Collection <span className="text-muted-foreground">(optional)</span>
                </label>
                <AppSelect
                  value={qaCollections.some((c) => c.id === qaCollection) || qaCollection === NEW_COLLECTION ? qaCollection : 'none'}
                  onChange={(v) => setQaCollection(v === 'none' ? '' : v)}
                  ariaLabel="Collection"
                  options={[
                    { value: 'none', label: 'No collection' },
                    ...qaCollections.map((c) => ({ value: c.id, label: c.name })),
                    { value: NEW_COLLECTION, label: '+ New collection…' },
                  ]}
                />
                {qaCollection === NEW_COLLECTION && (
                  <input
                    type="text"
                    value={qaNewCollection}
                    onChange={(e) => setQaNewCollection(e.target.value)}
                    placeholder="New collection name, e.g. Bali"
                    aria-label="New collection name"
                    autoFocus
                    className="mt-2 w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                  />
                )}
              </div>
              <div className="mb-4">
                <label className="mb-1.5 block text-sm font-medium text-muted-foreground">
                  Tags <span className="text-muted-foreground">(optional)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={qaTagInput}
                    onChange={(e) => setQaTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        qaAddTag();
                      }
                    }}
                    placeholder="Add a tag (e.g. pho, pizza)"
                    className="flex-1 rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                  />
                  <button
                    onClick={qaAddTag}
                    type="button"
                    aria-label="Add tag"
                    className="btn-add px-4"
                  >
                    <Plus size={18} />
                  </button>
                </div>
                {qaTags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {qaTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full bg-ai-soft px-2.5 py-1 text-xs font-medium text-ai-soft-foreground"
                      >
                        <Tag size={12} />
                        {tag}
                        <button
                          onClick={() => qaRemoveTag(tag)}
                          type="button"
                          className="text-muted-foreground transition-colors hover:text-destructive-text"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button
                onClick={handleQuickAddSave}
                disabled={qaSaving}
                className="btn-primary btn-lg w-full"
              >
                {qaSaving ? 'Saving...' : 'Save Venue'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── PAGE: OCCASION ── */
  if (page === 'occasion') {
    const canProceed = eventName.trim() && eventDate;
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-44">
        <BackButton onClick={() => setPage('hero')} />
        <div className="flex w-full flex-1 flex-col justify-center">
          <h2 className="mb-8 text-title text-foreground">What's the occasion?</h2>
          <input
            type="text"
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            placeholder="Event name"
            className="w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3.5 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <input
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="mt-4 w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3.5 text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring [color-scheme:dark]"
          />
          <p className="mt-3 text-sm text-muted-foreground">
            Choose a date for your night out
          </p>
        </div>
        <NextButton onClick={() => setPage('planMyNight')} disabled={!canProceed} />
      </div>
    );
  }

  /* ── PAGE: PLAN MY NIGHT (choice) ── */
  if (page === 'planMyNight') {
    if (loadingEdit) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background">
          <p className="text-sm text-foreground">Loading plan...</p>
        </div>
      );
    }
    const choiceButtons = [
      { key: 'randomNight', icon: Dice5, title: 'Curate a Random Night', desc: 'Pick from your saved venues by vibe & travel time' },
      { key: 'savedVenuesSelect', icon: FolderOpen, title: 'From Saved Venues', desc: 'Choose up to 3 venues from your list' },
      { key: 'sponsored', icon: Building2, title: 'Sponsored Venues', desc: 'Discover businesses near you' },
      { key: 'somethingNew', icon: Sparkles, title: 'Something New', desc: 'AI finds venues matching your taste' },
    ] as const;
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-24">
        <BackButton onClick={() => (editPlanId && onCancelEdit ? onCancelEdit() : setPage('occasion'))} />
        <div className="flex w-full flex-1 flex-col justify-center">
          <h2 className="mb-2 text-title text-foreground">Plan My Night</h2>
          <p className="mb-6 text-sm text-muted-foreground">How do you want to build your night out?</p>
          <div className="space-y-3">
            {choiceButtons.map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.key}
                  onClick={() => setPage(btn.key)}
                  className="flex w-full items-center gap-4 rounded-lg border border-border bg-card p-4 text-left shadow-1 transition-colors hover:border-input hover:bg-muted/50 active:scale-[0.98]"
                >
                  {/* Violet marks the AI-powered way in; the rest stay neutral. */}
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${btn.key === 'somethingNew' ? 'bg-ai-soft text-ai-soft-foreground' : 'bg-muted text-muted-foreground'}`}>
                    <Icon size={22} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-subheading text-foreground">{btn.title}</p>
                    <p className="text-small text-muted-foreground">{btn.desc}</p>
                  </div>
                  <ChevronRight size={20} className="text-muted-foreground" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  /* ── PAGE: RANDOM NIGHT (4a) ── */
  if (page === 'randomNight') {
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-44">
        <BackButton onClick={() => setPage('planMyNight')} />
        <div className="flex w-full flex-1 flex-col justify-center">
          <h2 className="mb-6 text-title text-foreground">Curate a Random Night</h2>
          <p className="mb-4 text-sm text-muted-foreground">Pick your vibes and we'll randomly select from your saved venues.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(VIBE_LABELS) as Vibe[]).map((vibe) => {
              const selected = selectedVibes.includes(vibe);
              return (
                <button
                  key={vibe}
                  onClick={() => toggleVibe(vibe)}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md border px-3 text-small transition-colors active:scale-95 ${
                    selected
                      ? 'border-transparent bg-primary-soft text-primary-soft-foreground'
                      : 'border-border bg-muted text-foreground hover:border-input'
                  }`}
                >
                  <span className="text-lg">{VIBE_LABELS[vibe].icon}</span>
                  {VIBE_LABELS[vibe].label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-center text-xs text-muted-foreground">Select 1–3 options</p>
          {selectedVibes.length > 0 && (
            <div className="mt-6">
              <TravelSlider value={travelTime} onChange={setTravelTime} />
            </div>
          )}
          <label className="mt-6 block text-sm font-medium text-foreground">📍 Where from?</label>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (e.target.value.trim()) setOriginCoord(null);
              }}
              placeholder={originCoord ? 'Using your location' : 'Suburb or postcode'}
              className={`flex-1 rounded-md border bg-card dark:bg-background px-4 py-3.5 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring ${
                originCoord ? 'border-input' : 'border-input'
              }`}
            />
            <button
              onClick={handleUseMyLocation}
              disabled={locating}
              aria-label="Use my location"
              className={`flex shrink-0 items-center justify-center rounded-md border px-4 py-3.5 text-sm font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                originCoord
                  ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                  : 'border-border bg-background text-primary-text hover:bg-muted'
              }`}
            >
              {locating ? <Loader2 size={18} className="animate-spin" /> : <LocateFixed size={18} />}
            </button>
          </div>
          {originCoord && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPin size={12} /> Location set to your current position
            </p>
          )}
          {locationError && (
            <p className="mt-2 text-xs text-destructive-text">{locationError}</p>
          )}
          {randomNightError && (
            <p className="mt-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
              {randomNightError}
            </p>
          )}
          {createError && (
            <p className="mt-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
              {createError}
            </p>
          )}
        </div>
        <NextButton
          onClick={handleRandomNight}
          disabled={randomNightLoading || selectedVibes.length === 0 || !effectiveOrigin}
          label={randomNightLoading ? 'Curating...' : 'Curate a Date'}
        />
      </div>
    );
  }

  /* ── PAGE: SAVED VENUES SELECT (4b) ── */
  if (page === 'savedVenuesSelect') {
    const toggleSavedSelect = (id: string) => {
      setSavedVenueSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else if (next.size < 3) next.add(id);
        return next;
      });
    };
    const canProceed = savedVenueSelectedIds.size >= 1;
    const handleProceed = async () => {
      const chosen = savedVenueList.filter((v) => savedVenueSelectedIds.has(v.id));
      if (chosen.length === 0) return;
      const vibes = new Set(selectedVibes);
      for (const v of chosen) vibes.add(v.type as Vibe);
      setSelectedVibes(Array.from(vibes).slice(0, 3) as Vibe[]);
      await buildAndCreatePlan(chosen.map((v) => ({ name: v.name, address: v.address, type: v.type, vibe_link: v.link })));
    };
    const q = savedVenueSearch.trim().toLowerCase();
    const shownSavedVenues = q
      ? savedVenueList.filter((v) =>
          savedVenueSelectedIds.has(v.id) ||
          [v.name, v.address, v.type, VIBE_LABELS[v.type as Vibe]?.label ?? '', ...(v.tags ?? [])]
            .some((f) => f.toLowerCase().includes(q)))
      : savedVenueList;
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-44">
        <BackButton onClick={() => setPage('planMyNight')} />
        <div className="flex w-full flex-1 flex-col justify-center">
          <h2 className="mb-2 text-title text-foreground">From Saved Venues</h2>
          <p className="mb-4 text-sm text-muted-foreground">Select up to 3 venues from your list.</p>
          {savedVenueListLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading...</p>
          ) : savedVenueList.length === 0 ? (
            <div className="py-8 text-center">
              <p className="mb-2 text-sm text-muted-foreground">No saved venues yet.</p>
              <p className="text-xs text-muted-foreground">Add venues from the Add Venue tab first.</p>
            </div>
          ) : (
            <>
              {/* Search by name, suburb, tag or type; picks stay picked while filtering. */}
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
                <input
                  type="search"
                  value={savedVenueSearch}
                  onChange={(e) => setSavedVenueSearch(e.target.value)}
                  placeholder="Search your venues…"
                  aria-label="Search your venues"
                  className="w-full rounded-md border border-input bg-card dark:bg-background py-3 pl-12 pr-4 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
              <p className="mb-3 text-xs font-medium text-foreground">{savedVenueSelectedIds.size}/3 selected</p>
              {shownSavedVenues.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">No saved venues match "{savedVenueSearch.trim()}".</p>
              )}
              <div className="space-y-3">
                {shownSavedVenues.map((v) => {
                  const isSelected = savedVenueSelectedIds.has(v.id);
                  return (
                    <div
                      key={v.id}
                      className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-all active:scale-[0.98] ${
                        isSelected
                          ? 'border-primary bg-primary-soft'
                          : 'border-border bg-card hover:border-input'
                      }`}
                    >
                      <VenueThumb venueId={v.id} type={v.type} photoUrl={v.photo_url} checked={!!v.photo_checked_at} />
                      <button
                        onClick={() => toggleSavedSelect(v.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <h3 className="truncate font-semibold text-foreground">{v.name}</h3>
                        <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                          <MapPin size={13} className="text-muted-foreground" /> {v.address}
                        </p>
                        <span className="mt-2 inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                          {VIBE_LABELS[v.type as Vibe]?.icon} {VIBE_LABELS[v.type as Vibe]?.label ?? v.type}
                        </span>
                      </button>
                      <a
                        href={googleMapsUrl(v.name, v.address)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`View ${v.name} on Google Maps`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-foreground transition-all active:scale-90 hover:bg-muted"
                      >
                        <MapPin size={15} />
                      </a>
                      {isSelected && (
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary">
                          <Check size={14} className="text-primary-foreground" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        {createError && (
          <p className="mt-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
            {createError}
          </p>
        )}
        <NextButton
          onClick={handleProceed}
          disabled={!canProceed || creating}
          label={creating ? 'Saving...' : 'Curate a Date'}
        />
      </div>
    );
  }

  /* ── PAGE: SPONSORED (4c) ── */
  if (page === 'sponsored') {
    const picked = new Set(sponsoredPicked.map((v) => v.id));
    const toggleSponsored = (v: SponsoredVenue) => {
      setSponsoredPicked((prev) =>
        prev.some((p) => p.id === v.id) ? prev.filter((p) => p.id !== v.id) : prev.length < 3 ? [...prev, v] : prev);
    };
    const handleProceed = async () => {
      if (sponsoredPicked.length === 0) return;
      const vibes = new Set(selectedVibes);
      for (const v of sponsoredPicked) vibes.add(v.type as Vibe);
      setSelectedVibes(Array.from(vibes).slice(0, 3) as Vibe[]);
      const planId = await buildAndCreatePlan(sponsoredPicked.map((v) => ({ name: v.business_name, address: v.address, type: v.type, vibe_link: v.instagram_link, venue_partner_id: v.id })));
      // An itinerary appearance, for the venues' numbers.
      if (planId) void recordSponsoredEvents(sponsoredPicked.map((v) => v.id), 'saved', planId);
    };
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-44">
        <BackButton onClick={() => setPage('planMyNight')} />
        <div className="flex w-full flex-1 flex-col justify-center">
          <h2 className="mb-2 flex items-center gap-2 text-title text-foreground"><Building2 size={26} /> Sponsored Venues</h2>
          <p className="mb-4 text-sm text-muted-foreground">Local businesses on The Unsaved. Pick up to 3 for your night, or tap one for its reviews. Reviewing a venue earns you a credit.</p>
          <Suspense fallback={<div className="flex justify-center py-10"><Loader2 size={22} className="animate-spin text-muted-foreground" /></div>}>
            <SponsoredVenuePicker selected={picked} onToggle={toggleSponsored} origin={originCoord} />
          </Suspense>
        </div>
        {createError && (
          <p className="mt-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
            {createError}
          </p>
        )}
        <NextButton
          onClick={handleProceed}
          disabled={sponsoredPicked.length === 0 || creating}
          label={creating ? 'Saving...' : 'Curate a Date'}
        />
      </div>
    );
  }

  /* ── PAGE: SOMETHING NEW (4d) ── */
  if (page === 'somethingNew') {
    const canProceed = discoveredVenues.length > 0;
    const handleProceed = async () => {
      if (discoveredVenues.length === 0) return;
      await buildAndCreatePlan(discoveredVenues.map((v) => ({ name: v.name, address: v.address, type: v.type, vibe_link: v.vibe_link })));
    };
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-44">
        {dupDialog}
        <BackButton onClick={() => setPage('planMyNight')} />
        <div className="flex w-full flex-1 flex-col justify-center">
          <h2 className="mb-2 text-title text-foreground">Something New</h2>
          <p className="mb-4 text-sm text-muted-foreground">Our AI finds venues near you that match your taste, learning from your saved venues.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(VIBE_LABELS) as Vibe[]).map((vibe) => {
              const selected = selectedVibes.includes(vibe);
              return (
                <button
                  key={vibe}
                  onClick={() => toggleVibe(vibe)}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md border px-3 text-small transition-colors active:scale-95 ${
                    selected
                      ? 'border-transparent bg-primary-soft text-primary-soft-foreground'
                      : 'border-border bg-muted text-foreground hover:border-input'
                  }`}
                >
                  <span className="text-lg">{VIBE_LABELS[vibe].icon}</span>
                  {VIBE_LABELS[vibe].label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-center text-xs text-muted-foreground">Select 1–3 options</p>
          {selectedVibes.length > 0 && (
            <div className="mt-6">
              <TravelSlider value={travelTime} onChange={setTravelTime} />
            </div>
          )}

          {/* Dietary filter chips */}
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium text-foreground">Dietary needs?</p>
            <div className="flex flex-wrap gap-2">
              {DIETARY_OPTIONS.map((opt) => {
                const isSaved = dietaryPreferences.includes(opt.key);
                const isToggled = adHocDietaryFilters.has(opt.key);
                const isActive = isSaved || isToggled;
                return (
                  <button
                    key={opt.key}
                    onClick={() => {
                      setAdHocDietaryFilters((prev) => {
                        const next = new Set(prev);
                        if (next.has(opt.key)) next.delete(opt.key);
                        else next.add(opt.key);
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-95 ${
                      isActive
                        ? 'border-transparent bg-ai-soft text-ai-soft-foreground'
                        : 'border-ai-soft-foreground/25 bg-card text-ai-soft-foreground hover:bg-ai-soft'
                    }`}
                  >
                    {opt.label}
                    {isSaved && !isToggled && (
                      <span className="ml-0.5 text-xs opacity-70">saved</span>
                    )}
                  </button>
                );
              })}
            </div>
            {dietaryPreferences.length > 0 && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Your saved preferences are applied automatically. Tap chips to add extra filters for this search.
              </p>
            )}
          </div>

          <label className="mt-6 block text-sm font-medium text-foreground">📍 Where from?</label>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (e.target.value.trim()) setOriginCoord(null);
              }}
              placeholder={originCoord ? 'Using your location' : 'Suburb or postcode'}
              className={`flex-1 rounded-md border bg-card dark:bg-background px-4 py-3.5 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring ${
                originCoord ? 'border-input' : 'border-input'
              }`}
            />
            <button
              onClick={handleUseMyLocation}
              disabled={locating}
              aria-label="Use my location"
              className={`flex shrink-0 items-center justify-center rounded-md border px-4 py-3.5 text-sm font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                originCoord
                  ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                  : 'border-border bg-background text-primary-text hover:bg-muted'
              }`}
            >
              {locating ? <Loader2 size={18} className="animate-spin" /> : <LocateFixed size={18} />}
            </button>
          </div>
          {originCoord && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPin size={12} /> Location set to your current position
            </p>
          )}
          {locationError && (
            <p className="mt-2 text-xs text-destructive-text">{locationError}</p>
          )}
          <div className="mt-4">
            <button
              onClick={handleDiscoverNew}
              disabled={newNightLoading || selectedVibes.length === 0 || !effectiveOrigin}
              className="btn-ai w-full"
            >
              {newNightLoading ? (
                <><Loader2 size={18} className="animate-spin" /> Finding venues...</>
              ) : (
                <><Sparkles size={18} /> Discover Venues</>
              )}
            </button>
          </div>
          {newNightError && (
            <p className="mt-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
              {newNightError}
            </p>
          )}
          {createError && (
            <p className="mt-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
              {createError}
            </p>
          )}
          {discoveredVenues.length > 0 && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-foreground">Itinerary preview</p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={handleDiscoverNew}
                    disabled={newNightLoading}
                    className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary-text disabled:opacity-40"
                  >
                    <RefreshCw size={12} /> Shuffle
                  </button>
                  <HelpTooltip text="Generates a fresh set of venue recommendations from AI, based on your selected vibe and location." />
                </div>
              </div>
              {discoveredVenues.map((v, i) => {
                const travel = newNightTravelTimes[v.name];
                const venueKey = `${v.name}|${v.address}`;
                const isSaved = savedDiscoveredIds.has(venueKey);
                const isSaving = savingDiscoveredId === venueKey;
                return (
                <div
                  key={`${v.name}-${v.address}`}
                  className="flex items-center gap-3 rounded-lg border border-border bg-card p-3"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-bold text-foreground">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-foreground">{v.name}</p>
                      {newNightDistanceLoading && travel === undefined && (
                        <span className="shrink-0 text-xs text-muted-foreground">…</span>
                      )}
                      {travel && (
                        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                          {travel} drive
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{v.address}</p>
                  </div>
                  <a
                    href={googleMapsUrl(v.name, v.address)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View ${v.name} on Google Maps`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-foreground transition-all active:scale-90 hover:bg-muted"
                  >
                    <MapPin size={15} />
                  </a>
                  <button
                    onClick={() => handleSaveDiscoveredVenue(v)}
                    disabled={isSaved || isSaving}
                    aria-label={isSaved ? 'Saved' : `Save ${v.name} to your venues`}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${
                      isSaved
                        ? 'border-success bg-success-soft text-success'
                        : 'border-border bg-primary-soft text-primary-soft-foreground hover:bg-muted disabled:opacity-50'
                    }`}
                  >
                    {isSaving ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : isSaved ? (
                      <Check size={15} />
                    ) : (
                      <Plus size={15} />
                    )}
                  </button>
                </div>
                );
              })}
            </div>
          )}
        </div>
        <NextButton
          onClick={handleProceed}
          disabled={!canProceed || creating}
          label={creating ? 'Saving...' : 'Curate a Date'}
        />
      </div>
    );
  }

  /* ── PAGE: ITINERARY ── */
  if (page === 'itinerary') {
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-24">
        <BackButton onClick={() => setPage('planMyNight')} />
        <div className="w-full">
          <h2 className="mb-2 text-title text-foreground">Your Itinerary</h2>
          {eventName && <p className="mb-1 text-sm text-foreground">{eventName}</p>}
          {eventDate && (
            <p className="mb-6 text-sm text-muted-foreground">
              {new Date(eventDate).toLocaleDateString('en-AU', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </p>
          )}

          <div className="space-y-4">
            {itinerary.map((stop, i) => {
              const timeKey = `${stop.name}-${stop.address}`;
              return (
                <div
                  key={timeKey}
                  className="rounded-lg border border-border bg-card p-4"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-border bg-background text-sm font-bold text-foreground">
                      {i + 1}
                    </span>
                    <TimeSelect
                      value={stopTimes[timeKey] ?? stop.time}
                      onChange={async (newTime) => {
                        setStopTimes((prev) => ({
                          ...prev,
                          [timeKey]: newTime,
                        }));
                        if (stop.stopId) {
                          try {
                            await updateStop(stop.stopId, { time: newTime });
                          } catch {
                            /* ignore — local state still updated */
                          }
                        }
                      }}
                      className="min-w-0 flex-1"
                    />
                  </div>
                  <h3 className="mt-3 text-heading text-foreground">{stop.name}</h3>
                  <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                    <MapPin size={14} className="text-muted-foreground" /> {stop.address}
                  </p>
                  {stop.vibe_link && (
                    <div className="mt-3 flex items-center gap-2">
                      <CheckItOut link={stop.vibe_link} />
                      <HelpTooltip text="Opens the reel, video or page this venue was saved from, so you can see what it's like." />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-8 space-y-3">
            {editPlanId && onNavigateToDashboard && (
              <button
                onClick={() => onNavigateToDashboard(editPlanId)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-6 py-3 text-base font-medium text-foreground transition-all active:scale-[0.98]"
              >
                <Check size={18} /> Done
              </button>
            )}
            <button
              onClick={() => setPage('share')}
              className="btn-primary w-full"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ── PAGE: SHARE ── */
  if (page === 'share') {
    return (
      <div className="relative flex min-h-screen flex-col overflow-y-auto bg-background px-6 pt-20 pb-24">
        <BackButton onClick={() => setPage('itinerary')} />
        <div className="w-full">
          <h2 className="mb-8 text-title text-foreground">Share your plan</h2>

          <button
            onClick={() => setInviteOpen(true)}
            className="btn-primary btn-lg w-full"
          >
            <Smartphone size={20} /> Invite Friends
          </button>
          <p className="mt-1.5 text-center text-xs text-muted-foreground">Friends on The Unsaved get a notification.</p>

          <button
            onClick={() => setShareOpen(true)}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-6 py-3 text-base font-medium text-foreground transition-all active:scale-[0.98]"
          >
            <Share2 size={18} /> Share on Social
          </button>
          <p className="mt-1.5 text-center text-xs text-muted-foreground">A link anyone can open, even without the app.</p>

          {plan && (
            <>
              <InviteFriendsModal open={inviteOpen} onClose={() => setInviteOpen(false)} planId={plan.id} />
              <ShareOnSocialDialog
                open={shareOpen}
                onClose={() => setShareOpen(false)}
                title={plan.title}
                message={buildInviteMessage(plan)}
                url={shareUrl}
              />
            </>
          )}

          {/* Who's Coming — real RSVPs only */}
          <div className="mt-8">
            <h3 className="mb-3 text-heading text-foreground">Who's Coming</h3>
            {rsvps.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No RSVPs yet. Share the link with your friends.
              </p>
            ) : (
              <ul className="space-y-2">
                {rsvps.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3"
                  >
                    <div>
                      <span className="font-medium text-foreground">{r.name}</span>
                      {r.is_host && <HostBadge />}
                      {r.status === 'declined' && r.decline_reason && (
                        <p className="text-xs text-muted-foreground">
                          "{r.decline_reason}"
                        </p>
                      )}
                    </div>
                    {r.status === 'in' && (
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                        <Check size={16} /> In
                      </span>
                    )}
                    {r.status === 'declined' && (
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-destructive-text">
                        <X size={16} /> Can't make it
                      </span>
                    )}
                    {r.status === 'pending' && (
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-warning">
                        <Clock3 size={16} /> Pending
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {plan && (
            <button
              onClick={() => { clearPlanDraft(); onNavigateToDashboard(editPlanId ?? plan.id); }}
              className="mt-8 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-6 py-3 text-base font-medium text-foreground transition-all active:scale-[0.98]"
            >
              <LayoutDashboard size={18} /> View Dashboard
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
