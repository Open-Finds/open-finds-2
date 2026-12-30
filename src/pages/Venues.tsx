import { tagLabel } from '../lib/taxonomy';
import { PlanIcon } from '../components/PlanIcon';
import { matchesDietary, matchesVenueSearch } from '../lib/venueSearch';
import { type ReactNode, Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useBackHandler } from '../lib/back';
import { EmptySide, PlacesToCome } from '../components/EmptySide';
import { Compass, Search, Plus, X, Loader2, Link2, Sparkles, MapPin, PencilLine, UserPlus, Users, UserMinus, Crown, LocateFixed } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { RemoveVenueDialog } from '../components/ConfirmDialog';
import { CollectionChooser } from '../components/MdShareExtras';
import { MdVenueFilterDialog } from '../components/MdVenueFilterDialog';
import { NO_FILTER, filterSize, matchesMulti, type MultiFilter } from '../lib/mdVenueFilter';
import { askCollection } from '../lib/askCollection';
import { BranchGroupWindow, DuplicatesWindow } from '../components/BranchWindows';
import { groupBranches, groupCardVenue, isBranchGroup, keepPair, keptPairs, pairKey, possibleDuplicates, splitChain, splitChains, type BranchGroup } from '../lib/venueBranches';
import {
  CollectionDialog, ChooseSeveral, CollectionTabs, ConfirmDialog, FilterButton, SortAndView, VenueFilterDialog, VenuePhoto, VenueRow, VenueTile,
  VenueSelectItem,
} from '../components/SavedVenuesControls';
import {
  collectionCovers, formatKm, loadCollectionSort, loadVenuePrefs, needsLocation, pageCollections as linedUp, rankCollections, saveCollectionSort,
  saveVenuePrefs, sortCollections, sortVenues, usedDietary, venueKm, type CollectionSort, type VenuePrefs,
} from '../lib/venueSort';
import { locateUser, GeolocationFailure, type Coord } from '../lib/geolocation';
import {
  fetchSavedVenues,
  insertSavedVenue,
  updateSavedVenueCoords,
  fetchCollections,
  createCollection,
  renameCollection,
  deleteCollection,
  addVenueToCollection,
  removeVenueFromCollection,
  fetchAllCollectionMemberships,
  fetchCollectionLastAdded,
  fetchCollectionPositions,
  saveCollectionPositions,
  type CollectionMember,
  fetchCollectionVenues,
  fetchCollectionMembers,
  removeCollectionMember,
  hasPremium,
  type CollectionVenue,
  type SavedVenue,
  type VenueType,
  type Collection,
} from '../lib/supabase';
import { pastedLink } from '../lib/links';
import { sourceUrl } from '../lib/aiSave';
import { geocodeAddress } from '../lib/apiKeys';
import { navigate } from '../lib/router';
import { SavedVenueCard } from '../components/SavedVenueCard';
import { CategoryPicker } from '../components/CategoryPicker';
import type { Category } from '../lib/taxonomy';
import { ShareCollectionModal } from '../components/ShareCollectionModal';
import { DuplicateVenueDialog, type PendingDuplicate } from '../components/DuplicateVenueDialog';
import { findSimilarVenues } from '../lib/venueMatch';
import { useAuth } from '../context/AuthContext';
import { TRIPS_ENABLED } from '../lib/features';
import { hasCached, useCachedState } from '../lib/cache';
import { LoadError } from '../components/LoadError';
import { AddressInput } from '../components/AddressInput';
import { VenueDetails } from '../components/VenueDetails';
import { lazyPage } from '../lib/lazyPage';
/** A list on a wide screen: two rows side by side. */
const TWO_COLUMNS = 'min-[1240px]:grid min-[1240px]:grid-cols-2 min-[1240px]:divide-y-0 min-[1240px]:[&>*]:border-b min-[1240px]:[&>*]:border-border';
/** With the dragging it needs, so only when it is opened. */
const AllCollectionsDialog = lazyPage(() => import('../components/AllCollectionsDialog').then((m) => m.AllCollectionsDialog));
import { AddToPlanDialog } from '../components/AddToPlanDialog';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { VenueSavedDialog } from '../components/VenueSavedDialog';
import { MdManyVenues } from '../components/MdManyVenues';
import { ScreenshotPicker } from '../components/ScreenshotPicker';
import { categoriesOf } from '../lib/taxonomy';
import { QuokkaLoading } from '../components/Quokka';

export function VenuesPage({ head, initialAdd = false, initialSearch, sharedLink, onSaveLink, saveVersion, pickCollections = false, multiFilter = false, multiActions = false, onFind, onPlan, onPlanSaved, onPlanMany, onPlanCollection, unreadCount, onNotifications }: {
  /** The top of You, which it is a side of. */
  head?: ReactNode;
  /** To Quick Find, while nothing is saved. */ onFind?: () => void;
  initialAdd?: boolean;
  /** MD's Settings, tracker 13: pick collections while saving a venue by hand. */
  pickCollections?: boolean;
  /** Tracker 20: several types and collections at once, any or all. */
  multiFilter?: boolean;
  /** MD's Settings, tracker 30: More, for the ticked venues. */
  multiActions?: boolean;
  /** Opened from Quick Find's See more: the search box starts with the place searched (e.g. Sydney). */
  initialSearch?: string;
  sharedLink?: string | null; onSaveLink: (link: string) => void; saveVersion: number; onPlan?: (venue: SavedVenue) => void;
  /** Create plan for something just saved here. */
  onPlanSaved: PlanVenues;
  /** Several venues at once, for one new plan. */
  onPlanMany?: (venues: SavedVenue[]) => void; onPlanCollection?: (id: string) => void;
  unreadCount?: number; onNotifications?: () => void;
}) {
  // Remembered between visits; the fresh copy loads behind it.
  const [venues, setVenues] = useCachedState<SavedVenue[]>('venues', []);
  const [collections, setCollections] = useCachedState<Collection[]>('venues:collections', []);
  const [memberships, setMemberships] = useCachedState<Record<string, string[]>>('venues:memberships', {});
  const [lastAdded, setLastAdded] = useCachedState<Record<string, string>>('venues:collection-added', {});
  // Your own drag order (collection_positions), and how the All collections window sorts (founder, 14 Dec).
  const [positions, setPositions] = useCachedState<Record<string, number>>('venues:collection-positions', {});
  const [collectionSort, setCollectionSort] = useState<CollectionSort>(loadCollectionSort);
  useEffect(() => saveCollectionSort(collectionSort), [collectionSort]);
  // Other people in each collection, for the faces in the window; looked up when it opens.
  const [collectionPeople, setCollectionPeople] = useState<Record<string, CollectionMember[]>>({});
  const [shareTarget, setShareTarget] = useState<Collection | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<Collection | null>(null);
  const [loading, setLoading] = useState(() => !hasCached('venues'));
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState(initialSearch ?? '');
  // Dietary and type live in the filter window (founder, 14 Dec). A venue must have every need chosen.
  const [dietaryFilter, setDietaryFilter] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [multi, setMulti] = useState<MultiFilter>(NO_FILTER);
  // The pencil opens the same edit window as the venue page; the bin, the same remove window (founder, 14 Dec).
  const [editVenue, setEditVenue] = useState<SavedVenue | null>(null);
  const [removeVenue, setRemoveVenue] = useState<SavedVenue | null>(null);
  /* ── Branches and duplicates (21 Dec 2026) ──
     A chain's branches show as one card that opens a window of them; "Not the same chain" and "Keep both" are
     remembered on this device. */
  const [branchGroup, setBranchGroup] = useState<BranchGroup<SavedVenue> | null>(null);
  const [split, setSplit] = useState<Set<string>>(() => splitChains());
  const [kept, setKept] = useState<Set<string>>(() => keptPairs());
  const [showDupes, setShowDupes] = useState(false);
  const [showAddForm, setShowAddForm] = useState(initialAdd || !!sharedLink);
  const [pickedCollections, setPickedCollections] = useState<string[]>([]);
  /** The boxes to type a place in by hand are open. */
  const [typeIt, setTypeIt] = useState(false);
  useEffect(() => { if (!showAddForm) setTypeIt(false); }, [showAddForm]);
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  // Choosing several venues for a plan (founder, 17 Dec); null when not choosing. Kept while searching and filtering.
  const [selected, setSelected] = useState<string[] | null>(null);
  const [planningSelected, setPlanningSelected] = useState(false);
  // MD's Settings, tracker 30.
  const [moreSelected, setMoreSelected] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<Category[]>([]);
  const sharedHandled = useRef(false);
  const [pageError, setPageError] = useState<string | null>(null);

  /* ── Sort and view (founder, 14 Dec): remembered on this device ── */
  const [prefs, setPrefs] = useState<VenuePrefs>(loadVenuePrefs);
  useEffect(() => saveVenuePrefs(prefs), [prefs]);
  // Closest and Furthest measure from the phone's location; if that's refused, from a suburb typed in.
  const [origin, setOrigin] = useState<Coord | null>(null);
  const [originName, setOriginName] = useState<string | null>(null);
  const [locating, setLocating] = useState(() => needsLocation(prefs.sort));
  const [locError, setLocError] = useState<string | null>(null);
  const [suburb, setSuburb] = useState('');
  const locAsked = useRef(false);
  const findMe = useCallback(async () => {
    locAsked.current = true;
    setLocating(true);
    setLocError(null);
    try {
      setOrigin(await locateUser());
      setOriginName(null);
    } catch (e) {
      setLocError(e instanceof GeolocationFailure ? e.message : 'Could not get your location. Enter a suburb or postcode instead.');
    } finally {
      setLocating(false);
    }
  }, []);
  useEffect(() => {
    if (needsLocation(prefs.sort) && !origin && !locAsked.current) void findMe();
  }, [prefs.sort, origin, findMe]);
  const applySuburb = async () => {
    const place = suburb.trim();
    if (!place) { setLocError('Enter a suburb or postcode first.'); return; }
    setLocating(true);
    try {
      const coords = await geocodeAddress(place);
      if (!coords) { setLocError(`Couldn't find ${place}. Try another suburb or postcode.`); return; }
      setOrigin(coords);
      setOriginName(place);
      setLocError(null);
    } finally {
      setLocating(false);
    }
  };

  // Collection tabs, and the window for New / Rename / Delete
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [allCollectionsOpen, setAllCollectionsOpen] = useState(false);
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);
  useBackHandler(!!openCollectionId, () => setOpenCollectionId(null));
  const { session, subscriptionTier, premiumUnlocked } = useAuth();
  const myId = session?.user.id ?? null;

  /* ── Shared collections ──
     Other members' venues are not in `venues` (that list is mine, via RLS), so
     an open collection fetches its full contents through the RPC and the view
     merges them: my rows stay live and editable, theirs render read-only. */
  const [sharedVenues, setSharedVenues] = useState<CollectionVenue[]>([]);
  const [memberCount, setMemberCount] = useState(0);

  /* ── Duplicate guard ──
     Before any save, look for venues the user already has that are probably
     the same place, and let them confirm. `dupPending` holds the dialog's
     contents; `dupProceed` is what to run if they choose to go ahead. */
  const [dupPending, setDupPending] = useState<PendingDuplicate[] | null>(null);
  const [dupProceed, setDupProceed] = useState<{ all: () => void; newOnly?: () => void } | null>(null);

  const closeDup = () => { setDupPending(null); setDupProceed(null); };

  const loadCollectionContents = useCallback(async (collectionId: string) => {
    try {
      const [cv, members] = await Promise.all([
        fetchCollectionVenues(collectionId),
        fetchCollectionMembers(collectionId),
      ]);
      setSharedVenues(cv);
      setMemberCount(members.length);
    } catch {
      setSharedVenues([]);
      setMemberCount(0);
    }
  }, []);

  useEffect(() => {
    if (openCollectionId) loadCollectionContents(openCollectionId);
    else { setSharedVenues([]); setMemberCount(0); }
  }, [openCollectionId, loadCollectionContents]);

  // Deep link: /venues?collection=<id> (from a notification or the Friends tab).
  useEffect(() => {
    const q = window.location.hash.split('?')[1];
    const id = q ? new URLSearchParams(q).get('collection') : null;
    if (id) setOpenCollectionId(id);
  }, []);

  // Add form state
  const [linkInput, setLinkInput] = useState(sharedLink ?? '');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [type, setType] = useState<VenueType>('food');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [collection, setCollection] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Typed in by hand and saved: what to do with it next (founder, 17 Dec).
  const [justSaved, setJustSaved] = useState<SavedVenue | null>(null);

  const loadAll = useCallback(async () => {
    if (!hasCached('venues')) setLoading(true);
    setLoadFailed(false);
    try {
      const [v, c, m, added, pos] = await Promise.all([
        fetchSavedVenues(),
        fetchCollections(),
        fetchAllCollectionMemberships(),
        // Only orders the collections: the page still loads without it.
        fetchCollectionLastAdded().catch(() => null),
        fetchCollectionPositions().catch(() => null),
      ]);
      setVenues(v);
      setCollections(c);
      setMemberships(m);
      if (added) setLastAdded(added);
      if (pos) setPositions(pos);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [setVenues, setCollections, setMemberships, setLastAdded, setPositions]);

  useEffect(() => {
    loadAll();
  }, [loadAll, saveVersion]);

  const collectionMap = useMemo(() => {
    const map: Record<string, Collection> = {};
    for (const c of collections) map[c.id] = c;
    return map;
  }, [collections]);

  const collectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const vid of Object.keys(memberships)) {
      for (const cid of memberships[vid]) {
        counts[cid] = (counts[cid] ?? 0) + 1;
      }
    }
    return counts;
  }, [memberships]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let result: SavedVenue[] = venues;
    if (openCollectionId) {
      const mine = result.filter((v) => (memberships[v.id] ?? []).includes(openCollectionId));
      const mineIds = new Set(mine.map((v) => v.id));
      const theirs = sharedVenues.filter((v) => !mineIds.has(v.id) && v.user_id !== myId);
      result = [...mine, ...theirs];
    }
    if (dietaryFilter.length) result = result.filter((v) => matchesDietary(v.tags, dietaryFilter));
    if (q) {
      const collectionNames = (v: SavedVenue) => (memberships[v.id] ?? []).map((id) => collections.find((c) => c.id === id)?.name ?? '').join(' ');
      result = result.filter((v) => matchesVenueSearch(v, q, collectionNames(v)));
    }
    if (multiFilter) return result.filter((v) => matchesMulti(v, multi, memberships));
    return result.filter((v) => !categoryFilter.length || categoriesOf(v).some((c) => categoryFilter.includes(c)));
  }, [venues, search, dietaryFilter, openCollectionId, memberships, sharedVenues, myId, categoryFilter, collections, multiFilter, multi]);

  const resetForm = () => {
    setName('');
    setAddress('');
    setType('food');
    setTags([]);
    setTagInput('');
    setCollection('');
    setLinkInput('');
    setError(null);
  };

  const addTag = () => {
    const tag = tagInput.trim().toLowerCase();
    if (!tag || tags.includes(tag)) {
      setTagInput('');
      return;
    }
    setTags([...tags, tag]);
    setTagInput('');
  };

  const removeTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const handleCreateCollection = async (n: string) => {
    try {
      const c = await createCollection(n);
      setCollections((prev) => [c, ...prev]);
      setOpenCollectionId(c.id);
    } catch {
      setPageError('Could not create that collection. Try again.');
    }
  };

  const handleRenameCollection = async (id: string, n: string) => {
    try {
      await renameCollection(id, n);
      setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, name: n } : c)));
    } catch {
      setPageError('Could not rename that collection. Try again.');
    }
  };

  // The window asks twice before this runs.
  const handleDeleteCollection = async (id: string) => {
    try {
      await deleteCollection(id);
      setCollections((prev) => prev.filter((c) => c.id !== id));
      setMemberships((prev) => {
        const next: Record<string, string[]> = {};
        for (const vid of Object.keys(prev)) {
          next[vid] = prev[vid].filter((cid) => cid !== id);
        }
        return next;
      });
      if (openCollectionId === id) setOpenCollectionId(null);
    } catch {
      setPageError('Could not delete that collection. Try again.');
    }
  };

  const handleToggleVenueInCollection = async (venueId: string, collectionId: string) => {
    const isMember = (memberships[venueId] ?? []).includes(collectionId);
    try {
      if (isMember) {
        await removeVenueFromCollection(collectionId, venueId);
        setMemberships((prev) => ({
          ...prev,
          [venueId]: (prev[venueId] ?? []).filter((cid) => cid !== collectionId),
        }));
      } else {
        await addVenueToCollection(collectionId, venueId);
        setLastAdded((prev) => ({ ...prev, [collectionId]: new Date().toISOString() }));
        setMemberships((prev) => ({
          ...prev,
          [venueId]: [...(prev[venueId] ?? []), collectionId],
        }));
      }
    } catch {
      setPageError('Could not update that collection. Try again.');
    }
  };

  const handleExtract = useCallback((incoming?: string) => {
    try {
      const link = sourceUrl(pastedLink(incoming ?? linkInput));
      setError(null);
      onSaveLink(link);
      // The save runs in its own window; this one steps aside for it.
      setShowAddForm(false);
    } catch {
      setError('Paste a valid HTTPS link first.');
    }
  }, [linkInput, onSaveLink]);
  useEffect(() => {
    if (!sharedLink || sharedHandled.current) return;
    sharedHandled.current = true;
    setShowAddForm(true);
    handleExtract(sharedLink);
  }, [sharedLink, handleExtract]);

  const handleSave = async () => {
    if (!name.trim() || !address.trim()) {
      setError('Name and address are required.');
      return;
    }
    const candidate = { name: name.trim(), address: address.trim(), link: linkInput.trim() || null };
    const matches = findSimilarVenues(candidate, venues);
    if (matches.length > 0) {
      setDupPending([{ candidate, matches }]);
      setDupProceed({ all: () => { closeDup(); void performSave(); } });
      return;
    }
    await performSave();
  };

  const performSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const savedVenue = await insertSavedVenue({
        name: name.trim(),
        address: address.trim(),
        type,
        link: linkInput.trim() || null,
        lat: null,
        lon: null,
        tags,
        collection: collection.trim() || null,
      });
      const coords = await geocodeAddress(address.trim());
      if (coords) await updateSavedVenueCoords(savedVenue.id, coords.lat, coords.lon);
      if (pickCollections && pickedCollections.length) {
        const added = await Promise.allSettled(pickedCollections.map((id) => addVenueToCollection(id, savedVenue.id)));
        if (added.some((result) => result.status === 'rejected')) setPageError('The venue is saved, but not in every collection you picked.');
        setPickedCollections([]);
      }
      setJustSaved({ ...savedVenue, lat: coords?.lat ?? null, lon: coords?.lon ?? null });
      setShowAddForm(false);
      resetForm();
      loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save venue');
    } finally {
      setSaving(false);
    }
  };

  const filterCount = multiFilter ? filterSize(multi) : categoryFilter.length + dietaryFilter.length;
  const hasFilters = search.trim() !== '' || filterCount > 0;
  const clearFilters = () => {
    setSearch('');
    setDietaryFilter([]);
    setCategoryFilter([]);
    setMulti(NO_FILTER);
  };

  const openCollection = openCollectionId ? collectionMap[openCollectionId] : null;
  const availableDietary = useMemo(() => usedDietary(venues), [venues]);
  const duplicates = useMemo(() => possibleDuplicates(venues.filter((v) => v.user_id === myId), kept), [venues, myId, kept]);
  const { placed, unplaced } = useMemo(() => sortVenues(filtered, prefs.sort, origin), [filtered, prefs.sort, origin]);
  const distanceOf = (v: SavedVenue) => {
    if (!needsLocation(prefs.sort)) return null;
    const km = venueKm(origin, v);
    return km == null ? null : formatKm(km);
  };

  /* ── Group collections: "Save to my venues" ──
     A member can copy someone else's venue into their own list. The original
     stays in the group collection; the copy carries the place and its link,
     not the other person's note, rating or visited mark. */
  const alreadyMine = (v: SavedVenue) => findSimilarVenues(v, venues).some((m) => m.confidence >= 0.9);
  const saveToMine = async (v: SavedVenue) => {
    try {
      const copy = await insertSavedVenue({
        name: v.name, address: v.address, type: v.type, link: v.link, lat: v.lat, lon: v.lon, tags: v.tags,
      });
      setVenues((prev) => [copy, ...prev]);
      askCollection(copy);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that venue');
    }
  };

  const removedVenue = (id: string) => {
    setVenues((prev) => prev.filter((p) => p.id !== id));
    setMemberships((prev) => { const next = { ...prev }; delete next[id]; return next; });
  };

  const cardProps = (v: SavedVenue) => ({
    onOpen: () => setDetail(v),
    venue: v,
    readOnly: v.user_id !== myId,
    onSaveToMine: v.user_id !== myId ? () => saveToMine(v) : undefined,
    savedToMine: v.user_id !== myId && alreadyMine(v),
    isEditing: false,
    onEditStart: () => setEditVenue(v),
    onEditEnd: () => {},
    onSaved: (updated: SavedVenue) => setVenues((prev) => prev.map((p) => (p.id === updated.id ? updated : p))),
    onDeleted: v.user_id === myId ? removedVenue : undefined,
    collections,
    venueCollectionIds: memberships[v.id] ?? [],
    onToggleCollection: (cid: string) => handleToggleVenueInCollection(v.id, cid),
    distanceLabel: distanceOf(v),
  });

  /** The chosen view: list rows, a grid, the full cards, or photos only (founder, 14 Dec). */
  const chosen = (selected ?? []).flatMap((id) => venues.find((v) => v.id === id) ?? []);
  const toggleSelected = (id: string) => setSelected((now) => !now ? [id] : now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  const renderVenues = (list: SavedVenue[]) => {
    // Choosing keeps the view they were in (founder, 17 Dec).
    if (selected) return <ul aria-label="Choose venues" className={{
      list: `divide-y divide-border overflow-hidden rounded-lg border border-border bg-card ${TWO_COLUMNS}`,
      grid: 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4', photo: 'grid grid-cols-3 gap-1 sm:grid-cols-4 lg:grid-cols-6', large: 'listing-grid',
    }[prefs.view]}>{list.map((v) =>
      <VenueSelectItem key={v.id} view={prefs.view} venue={v} distance={distanceOf(v)} canFetch={v.user_id === myId} selected={selected.includes(v.id)} onToggle={() => toggleSelected(v.id)} />)}</ul>;
    const tile = (v: SavedVenue) => {
      const mine = v.user_id === myId;
      return { venue: v, distance: distanceOf(v), onOpen: () => setDetail(v), readOnly: !mine,
        onEdit: mine ? () => setEditVenue(v) : undefined, onRemove: mine ? () => setRemoveVenue(v) : undefined };
    };
    // Only your own venues group; someone else's in a shared collection stay as they are.
    const items = groupBranches(list, split, (v) => v.user_id === myId);
    const group = (g: BranchGroup<SavedVenue>) => ({ venue: groupCardVenue(g), distance: distanceOf(g.venues[0]), onOpen: () => setBranchGroup(g) });
    const key = (item: SavedVenue | BranchGroup<SavedVenue>) => (isBranchGroup(item) ? `chain:${item.key}` : item.id);
    switch (prefs.view) {
      case 'list':
        return <ul className={`divide-y divide-border overflow-hidden rounded-lg border border-border bg-card ${TWO_COLUMNS}`}>{items.map((v) => <VenueRow key={key(v)} {...(isBranchGroup(v) ? group(v) : tile(v))} />)}</ul>;
      case 'grid':
        return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{items.map((v) => <VenueTile key={key(v)} {...(isBranchGroup(v) ? group(v) : tile(v))} />)}</div>;
      case 'photo':
        return <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 lg:grid-cols-6">{items.map((v) => <VenuePhoto key={key(v)} {...(isBranchGroup(v) ? group(v) : tile(v))} />)}</div>;
      default:
        return <div className="listing-grid">{items.map((v) => isBranchGroup(v)
          ? <SavedVenueCard key={key(v)} venue={groupCardVenue(v)} readOnly isEditing={false} onEditStart={() => {}} onEditEnd={() => {}} onSaved={() => {}}
            onOpen={() => setBranchGroup(v)} distanceLabel={distanceOf(v.venues[0])} />
          : <SavedVenueCard key={v.id} {...cardProps(v)} />)}</div>;
    }
  };

  const total = venues.length;
  /** Nothing to search, filter or sort yet, so none of that is there. */
  const nothingSaved = !loading && !loadFailed && !total && !collections.length && !hasFilters;
  // The page line stays most recently added to first (founder, 14 Dec); the window has its own sort.
  const pageCollections = useMemo(() => linedUp(rankCollections(collections, lastAdded), openCollectionId), [collections, lastAdded, openCollectionId]);
  const windowCollections = useMemo(() => sortCollections(collections, collectionSort, lastAdded, collectionCounts, positions),
    [collections, collectionSort, lastAdded, collectionCounts, positions]);
  const covers = useMemo(() => collectionCovers(venues, memberships), [venues, memberships]);
  useEffect(() => {
    if (!allCollectionsOpen || !collections.length) return;
    let live = true;
    void Promise.all(collections.map((c) => fetchCollectionMembers(c.id).then((m) => [c.id, m] as const).catch(() => [c.id, []] as const)))
      .then((rows) => { if (live) setCollectionPeople(Object.fromEntries(rows.map(([id, m]) => [id, m.filter((p) => p.user_id !== myId)]))); });
    return () => { live = false; };
  }, [allCollectionsOpen, collections, myId]);
  const handleLeaveCollection = async (id: string) => {
    if (!myId) return;
    try {
      await removeCollectionMember(id, myId);
      if (openCollectionId === id) setOpenCollectionId(null);
      setCollections((prev) => prev.filter((c) => c.id !== id));
    } catch {
      setPageError('Could not leave that collection. Try again.');
    }
  };
  const handleReorder = (ids: string[]) => {
    setPositions(Object.fromEntries(ids.map((id, i) => [id, i])));
    void saveCollectionPositions(ids).catch(() => setPageError('Could not save your collection order. Try again.'));
  };

  // Something is in the boxes already, or did not save: they stay open.
  const byHand = typeIt || !!name || !!address;
  return (
    <div className="ux-page" data-choosing={!!selected}>
      {detail && <VenueDetails venue={detail} owned={detail.user_id === myId} onClose={() => setDetail(null)}
        checkAddress
        onPlan={() => { onPlan?.(detail); setDetail(null); }}
        collections={collections} venueCollectionIds={memberships[detail.id] ?? []}
        onToggleCollection={(cid) => handleToggleVenueInCollection(detail.id, cid)}
        onDeleted={(id) => { setVenues((prev) => prev.filter((p) => p.id !== id)); setDetail(null); }}
        onSaved={(updated) => { setDetail(updated); setVenues((prev) => prev.map((v) => v.id === updated.id ? updated : v)); }}
        related={venues} onOpenVenue={setDetail} onCopied={(saved) => setVenues((prev) => [saved, ...prev.filter((v) => v.id !== saved.id)])} unreadCount={unreadCount} onNotifications={onNotifications} />}
      {selected && <div className="ux-action-bar shadow-2" role="region" aria-label="Chosen venues">
        <p className="min-w-0 truncate text-label tabular-nums" aria-live="polite">{chosen.length} selected</p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="btn-outline" onClick={() => setSelected(null)}>Cancel</button>
          {multiActions && <button type="button" className="btn-outline" disabled={!chosen.length} onClick={() => setMoreSelected(true)}>More</button>}
          <button type="button" className="btn-ai" disabled={!chosen.length} onClick={() => setPlanningSelected(true)}><PlanIcon size={17} />Add to plan</button>
        </div>
      </div>}
      {justSaved && <VenueSavedDialog onClose={() => setJustSaved(null)} onPlan={(v) => { setJustSaved(null); onPlanSaved(v); }}
        venue={{ name: justSaved.name, address: justSaved.address, type: justSaved.type, link: justSaved.link, lat: justSaved.lat, lon: justSaved.lon, tags: justSaved.tags ?? [] }} />}
      {moreSelected && <MdManyVenues venues={chosen} myId={myId ?? undefined} onClose={() => setMoreSelected(false)}
        onChanged={(updated) => setVenues((prev) => prev.map((v) => updated.find((u) => u.id === v.id) ?? v))}
        onDeleted={(ids) => ids.forEach(removedVenue)} onDone={() => { setSelected(null); loadAll(); }} />}
      {planningSelected && <AddToPlanDialog venues={chosen} onClose={() => setPlanningSelected(false)} onAdded={() => setSelected(null)}
        onNewPlan={() => { setPlanningSelected(false); setSelected(null); onPlanMany?.(chosen); }} />}
      <DuplicateVenueDialog
        pending={dupPending}
        onAddAnyway={() => dupProceed?.all()}
        onSkipDuplicates={dupProceed?.newOnly}
        onCancel={closeDup}
      />
      {multiFilter ? <MdVenueFilterDialog open={filterOpen} onOpenChange={setFilterOpen} filter={multi} onFilter={setMulti}
        collections={pageCollections} availableDietary={availableDietary} resultCount={filtered.length}
        sorting={<SortAndView sort={prefs.sort} onSort={(sort) => setPrefs((p) => ({ ...p, sort }))} view={prefs.view} onView={(view) => setPrefs((p) => ({ ...p, view }))} />}
        choosing={onPlanMany && venues.length > 0 ? <ChooseSeveral onSelect={() => { setFilterOpen(false); setSelected(selected ?? []); }} /> : undefined} /> : <VenueFilterDialog
        open={filterOpen} onOpenChange={setFilterOpen}
        categories={categoryFilter} onCategories={setCategoryFilter}
        dietary={dietaryFilter} onDietary={setDietaryFilter}
        availableDietary={availableDietary}
        sort={prefs.sort} onSort={(sort) => setPrefs((p) => ({ ...p, sort }))}
        view={prefs.view} onView={(view) => setPrefs((p) => ({ ...p, view }))}
        onSelect={onPlanMany && venues.length > 0 ? () => { setFilterOpen(false); setSelected(selected ?? []); } : undefined}
        resultCount={filtered.length}
      />}
      <Dialog open={!!editVenue} onOpenChange={(open) => { if (!open) setEditVenue(null); }}>
        <DialogContent className="sm:max-w-2xl"><div className="min-w-0">
          <DialogHeader><DialogTitle>Edit venue</DialogTitle><DialogDescription>Changes update your saved venues.</DialogDescription></DialogHeader>
          {editVenue && <SavedVenueCard venue={editVenue} isEditing onEditStart={() => {}} onEditEnd={() => setEditVenue(null)}
            onSaved={(updated) => setVenues((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))}
            collections={collections} venueCollectionIds={memberships[editVenue.id] ?? []}
            onToggleCollection={(cid) => handleToggleVenueInCollection(editVenue.id, cid)}
            onDeleted={(id) => { setEditVenue(null); removedVenue(id); }} />}
        </div></DialogContent>
      </Dialog>
      <RemoveVenueDialog venue={removeVenue} onOpenChange={(open) => { if (!open) setRemoveVenue(null); }} onRemoved={removedVenue} />
      <BranchGroupWindow group={branchGroup} distanceOf={distanceOf} onClose={() => setBranchGroup(null)}
        onOpen={(v) => { setBranchGroup(null); setDetail(v); }}
        onSplit={(chain) => { setSplit(new Set(splitChain(chain))); setBranchGroup(null); }} />
      <DuplicatesWindow open={showDupes} pairs={duplicates} onClose={() => setShowDupes(false)}
        onOpen={(v) => { setShowDupes(false); setDetail(v); }} onRemove={setRemoveVenue}
        onKeep={(a, b) => setKept(new Set(keepPair(pairKey(a, b))))} />
      <Suspense fallback={null}>{allCollectionsOpen && <AllCollectionsDialog
        open={allCollectionsOpen}
        onOpenChange={setAllCollectionsOpen}
        collections={windowCollections}
        counts={collectionCounts}
        covers={covers}
        members={collectionPeople}
        myId={myId}
        active={openCollectionId}
        sort={collectionSort}
        onSort={setCollectionSort}
        onSelect={setOpenCollectionId}
        onNew={() => { setAllCollectionsOpen(false); setNewCollectionOpen(true); }}
        onShare={setShareTarget}
        onRename={handleRenameCollection}
        onDelete={handleDeleteCollection}
        onLeave={handleLeaveCollection}
        onReorder={handleReorder}
      />}</Suspense>
      <ConfirmDialog
        open={!!leaveTarget}
        onOpenChange={(o) => { if (!o) setLeaveTarget(null); }}
        title={leaveTarget ? `Leave “${leaveTarget.name}”?` : ''}
        body="You'll stop seeing this collection. Your own saved venues stay saved. The owner can add you again."
        confirm="Leave collection"
        onConfirm={async () => { if (leaveTarget) await handleLeaveCollection(leaveTarget.id); }}
      />
      <CollectionDialog
        open={newCollectionOpen}
        onOpenChange={setNewCollectionOpen}
        onCreate={handleCreateCollection}
      />
      {shareTarget && (
        <ShareCollectionModal
          collection={shareTarget}
          open
          onOpenChange={(o) => { if (!o) setShareTarget(null); }}
          onChanged={() => {
            if (openCollectionId === shareTarget.id) void loadCollectionContents(shareTarget.id);
            void fetchCollectionMembers(shareTarget.id).then((m) => setCollectionPeople((prev) => ({ ...prev, [shareTarget.id]: m.filter((p) => p.user_id !== myId) }))).catch(() => {});
          }}
        />
      )}

      {/* Add a venue: a window in the middle of the screen, not a form pushing the list down (founder, 14 Dec). */}
      <Dialog open={showAddForm} onOpenChange={setShowAddForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save a place</DialogTitle>
            <DialogDescription className="sr-only">Paste a link, pick screenshots, or enter a venue yourself.</DialogDescription>
          </DialogHeader>
          <div>
                {error && (
                  <p className="mb-4 rounded-xl border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
                    {error}
                  </p>
                )}

                {/* Link extraction */}
                <div className="mb-4">
                  <label className="mb-2 block text-sm font-medium text-muted-foreground">
                    Paste a social or venue link
                  </label>
                  <div className="relative">
                    <Link2 className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
                    <input
                      type="url"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="https://instagram.com/..."
                      className="w-full rounded-md border border-input bg-card dark:bg-background py-3 pl-12 pr-4 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                    />
                  </div>
                  <button type="button"
                    onClick={() => handleExtract()}
                    className={`mt-3 w-full ${byHand ? 'btn-ai-soft h-12' : 'btn-primary'}`}
                  >
                    <Sparkles size={18} aria-hidden />Save from this link
                  </button>
                  <ScreenshotPicker className="mt-3" onSaved={() => void loadAll()}
                    onPlan={(venue, more) => { setShowAddForm(false); onPlanSaved(venue, more); }} />
                </div>

                {/* What the app is for comes first (founder, 30 Dec 2026); typing it all in is always there, one tap away. */}
                {!byHand ? <button type="button" className="btn-ghost w-full" onClick={() => setTypeIt(true)}><PencilLine size={18} aria-hidden />Type it in myself</button>
                : <div className="border-t border-border pt-4">
                    <p className="mb-3 text-sm text-muted-foreground">Or enter the venue manually</p>
                    <div className="mb-3">
                      <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Venue name</label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Brazico Churrasco"
                        className="w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                      />
                    </div>
                    <div className="mb-3">
                      <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Venue address</label>
                      <AddressInput
                        value={address}
                        onChange={setAddress}
                        placeholder="Start typing an address or venue"
                        ariaLabel="Venue address"
                        className="w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                      />
                    </div>
                    <div className="mb-3">
                      <label className="mb-1.5 block text-sm font-medium text-muted-foreground">Type</label>
                      <CategoryPicker type={type} tags={tags} onChange={(value) => { setType(value.type); setTags(value.tags); }} />
                    </div>
                    <div className="mb-4">
                      <label className="mb-1.5 block text-sm font-medium text-muted-foreground">
                        Tags <span className="text-muted-foreground">(optional)</span>
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addTag();
                            }
                          }}
                          placeholder="Add a tag (e.g. pho, pizza)"
                          className="flex-1 rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                        />
                        <button
                          onClick={addTag}
                          type="button"
                          aria-label="Add tag"
                          className="btn-add px-4"
                        >
                          <Plus size={18} />
                        </button>
                      </div>
                      {tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 rounded-full bg-ai-soft px-2.5 py-1 text-xs font-medium text-ai-soft-foreground"
                            >
                              {tagLabel(tag)}
                              <button
                                onClick={() => removeTag(tag)}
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
                    {pickCollections && <div className="mb-4"><CollectionChooser selected={pickedCollections} onChange={setPickedCollections} note="The venue goes in here when you save it." /></div>}
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="btn-primary btn-lg w-full"
                    >
                      {saving ? 'Saving...' : 'Save manually'}
                    </button>
                </div>}
          </div>
        </DialogContent>
      </Dialog>

      {head}
      <div className="mx-auto w-full">

        {pageError && (
          <p role="alert" className="mt-4 flex items-center justify-between gap-2 rounded-md border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">
            {pageError}
            <button type="button" aria-label="Dismiss" onClick={() => setPageError(null)} className="shrink-0"><X size={16} /></button>
          </p>
        )}

        {/* Search, with sort, view, type, dietary and choosing several behind one button (founder, 26 Dec 2026) */}
        {!nothingSaved && <><div className="mt-3 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={openCollection ? 'Search in this collection' : 'Search saved venues'}
              placeholder={openCollection ? 'Search in this collection' : total ? `Search ${total} ${total === 1 ? 'place' : 'places'}` : 'Search your places'}
              className="h-12 w-full rounded-md border border-input bg-card pl-12 pr-4 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none dark:bg-background"
            />
          </div>
          <FilterButton count={filterCount} onClick={() => setFilterOpen(true)} />
        </div>

        {/* All, as many collections as fit on one line, then the All button (founder, 14 Dec) */}
        <CollectionTabs
          className="mt-3"
          collections={pageCollections}
          allCount={collections.length}
          counts={collectionCounts}
          total={total}
          active={openCollectionId}
          onSelect={setOpenCollectionId}
          onShowAll={() => setAllCollectionsOpen(true)}
        /></>}

        {openCollection && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {memberCount > 0 && (
              <span className="flex min-h-9 items-center gap-1 rounded-full border border-border px-3 text-small text-foreground" title="Shared collection">
                <Users size={14} aria-hidden /> {memberCount + 1} people
              </span>
            )}
            {openCollection.user_id === myId ? (
              <button onClick={() => setShareTarget(openCollection)} className="btn-outline btn-sm">
                <UserPlus size={16} aria-hidden /> Add friends
              </button>
            ) : (
              <button
                onClick={() => setLeaveTarget(openCollection)}
                className="btn-outline btn-sm text-muted-foreground"
              >
                <UserMinus size={16} /> Leave
              </button>
            )}
            {TRIPS_ENABLED && <button
              onClick={() => navigate(hasPremium(subscriptionTier, premiumUnlocked) ? `/trip-setup?collection=${openCollectionId}` : '/subscription')}
              className="btn-secondary btn-sm"
            >
              <MapPin size={16} /> Plan a Trip <Crown size={13} aria-label="Premium" />
            </button>}
            <button className="btn-brand btn-sm ml-auto" onClick={() => onPlanCollection?.(openCollection.id)} disabled={!onPlanCollection}>
              <PlanIcon size={16} />Plan from this collection
            </button>
          </div>
        )}

        {needsLocation(prefs.sort) && (
          <div className="mt-3 text-small text-muted-foreground">
            {locating ? (
              <p className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" aria-hidden /> Finding your location…</p>
            ) : !origin ? (
              <div>
                <p className={locError ? "text-destructive-text" : undefined}>{locError ?? "Enter a suburb or postcode to measure from."}</p>
                <div className="mt-2 flex gap-2">
                  <label htmlFor="sort-suburb" className="sr-only">Suburb or postcode</label>
                  <input id="sort-suburb" type="text" value={suburb} onChange={(e) => { setSuburb(e.target.value); setLocError(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void applySuburb(); } }}
                    placeholder="Newtown or 2042"
                    className="h-11 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none dark:bg-background" />
                  <button type="button" className="btn-outline btn-sm" onClick={() => void applySuburb()}>Use</button>
                  <button type="button" className="btn-ghost btn-sm text-info" aria-label="Use my location" onClick={() => void findMe()}><LocateFixed size={16} aria-hidden /></button>
                </div>
              </div>
            ) : (
              <p className="flex flex-wrap items-center gap-x-2">
                <span className="flex items-center gap-1"><LocateFixed size={14} className="text-info" aria-hidden />Distances from {originName ?? 'your location'}</span>
                <button type="button" className="text-info underline-offset-2 hover:underline" onClick={() => { setOrigin(null); setLocError(null); }}>Change</button>
              </p>
            )}
          </div>
        )}

        {/* Results */}
        <div className="mt-3">
          {loading ? (
            <QuokkaLoading />
          ) : loadFailed && venues.length === 0 ? (
            <LoadError onRetry={loadAll} />
          ) : nothingSaved ? (
            <EmptySide picture={<PlacesToCome />} title="Nothing saved yet" text="Seen somewhere good on TikTok or Instagram? Share it to The Unsaved and it lands here.">
              <button type="button" onClick={() => { resetForm(); setShowAddForm(true); }} className="btn-primary h-12"><Plus size={18} aria-hidden />Save a place</button>
              {onFind && <button type="button" onClick={onFind} className="btn-ai-soft"><Compass size={18} aria-hidden />Look in Quick Find</button>}
            </EmptySide>
          ) : filtered.length === 0 ? (
            <div className="rounded-md border border-border bg-background py-12 text-center">
              {hasFilters ? (
                <>
                  <p className="text-sm text-muted-foreground">No venues match your filters.</p>
                  <button onClick={clearFilters} className="mt-2 text-sm font-medium text-info underline-offset-2 hover:underline">
                    Clear filters
                  </button>
                </>
              ) : openCollection ? (
                <p className="text-sm text-muted-foreground">No venues in this collection yet. Add one from a venue's page.</p>
              ) : null}
            </div>
          ) : (
            <>
              {hasFilters && (
                <p className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
                  <span className="tabular-nums">{filtered.length} venue{filtered.length === 1 ? '' : 's'}</span>
                  <button onClick={clearFilters} className="font-medium text-info underline-offset-2 hover:underline">Clear filters</button>
                </p>
              )}
              {duplicates.length > 0 && !openCollection && (
                <p className="mb-3 flex items-center justify-between gap-3 rounded-md bg-info-soft px-3 py-2 text-small text-foreground">
                  <span className="min-w-0">{duplicates.length === 1 ? '1 venue looks' : `${duplicates.length} venues look`} saved twice.</span>
                  <button type="button" className="shrink-0 font-medium text-info underline-offset-2 hover:underline" onClick={() => setShowDupes(true)}>Check duplicates</button>
                </p>
              )}
              {renderVenues(placed)}
              {unplaced.length > 0 && (
                <section className="mt-8" aria-labelledby="no-location">
                  <h2 id="no-location" className="text-heading text-foreground">No location</h2>
                  <p className="mb-3 mt-1 text-small text-muted-foreground">These addresses couldn't be found on the map, so they can't be sorted by distance. Edit a venue to fix its address.</p>
                  {renderVenues(unplaced)}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
