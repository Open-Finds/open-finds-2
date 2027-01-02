import { useEffect, useState, useCallback } from 'react';
import { PageTitle } from '../components/PageTitle';
import { parseLocalDate } from '../lib/time';
import { navigate } from '../lib/router';
import {
  fetchTrip,
  fetchPlan,
  fetchStops,
  fetchStopRsvpsByPlan,
  sortStops,
  sortStopsByTime,
  resequenceStopsByTime,
  updatePlan,
  insertStop,
  deleteStop,
  reorderStops,
  fetchSavedVenues,
  fetchCollections,
  fetchCollectionVenueIds,
  type Trip,
  type Plan,
  type Stop,
  type StopRsvp,
  type SavedVenue,
  type VenueType,
  fetchRecentPlanHistory,
  type Collection,
} from '../lib/supabase';
import { discoverSmartVenueCandidates, type VenueCandidate } from '../lib/openai';
import { StopCard } from '../components/StopCard';
import { useAuth } from '../context/AuthContext';
import { TimeSelect } from '../components/ui/select';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  MapPin,
  Navigation,
  Check,
  X,
  Loader2,
  Compass,
  Home,
  Plus,
  Sparkles,
  Search,
  Trash2,
  Folder,
} from 'lucide-react';

export function TripDayPage({ tripId, dayId }: { tripId: string; dayId: string }) {
  const { dietaryPreferences } = useAuth();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [stopRsvps, setStopRsvps] = useState<StopRsvp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add stop state
  const [showAddStop, setShowAddStop] = useState(false);
  const [addStopName, setAddStopName] = useState('');
  const [addStopAddress, setAddStopAddress] = useState('');
  const [addStopTime, setAddStopTime] = useState('15:00');
  const [addStopVibe, setAddStopVibe] = useState<VenueType>('food');
  const [savingStop, setSavingStop] = useState(false);

  // Venue picker state
  const [showVenuePicker, setShowVenuePicker] = useState(false);
  const [savedVenues, setSavedVenues] = useState<SavedVenue[]>([]);
  const [venueSearch, setVenueSearch] = useState('');
  const [collections, setCollections] = useState<Collection[]>([]);
  const [venuePickerCollection, setVenuePickerCollection] = useState<string | null>(null);
  const [pickerCollectionVenueIds, setPickerCollectionVenueIds] = useState<string[]>([]);

  // AI suggest state
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiResults, setAiResults] = useState<VenueCandidate[]>([]);
  const [aiSelected, setAiSelected] = useState<Set<number>>(new Set());

  // Accommodation editing
  const [editingAccommodation, setEditingAccommodation] = useState(false);
  const [accName, setAccName] = useState('');
  const [accAddress, setAccAddress] = useState('');
  const [savingAcc, setSavingAcc] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, p, s, r] = await Promise.all([
        fetchTrip(tripId),
        fetchPlan(dayId),
        fetchStops(dayId),
        fetchStopRsvpsByPlan(dayId),
      ]);
      setTrip(t);
      setPlan(p);
      setStops(sortStops(s));
      setStopRsvps(r);
      setAccName(p?.accommodation_name ?? '');
      setAccAddress(p?.accommodation_address ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load day.');
    } finally {
      setLoading(false);
    }
  }, [tripId, dayId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetchSavedVenues().then(setSavedVenues).catch(() => {});
    fetchCollections().then(setCollections).catch(() => {});
  }, []);

  useEffect(() => {
    if (venuePickerCollection) {
      fetchCollectionVenueIds(venuePickerCollection).then(setPickerCollectionVenueIds).catch(() => {});
    } else {
      setPickerCollectionVenueIds([]);
    }
  }, [venuePickerCollection]);

  const handleStopSaved = async (updated: Stop) => {
    // Persist the chronological order, not just the on-screen one.
    const next = stops.map((s) => (s.id === updated.id ? updated : s));
    setStops(sortStopsByTime(next));
    try {
      setStops(await resequenceStopsByTime(dayId, next));
    } catch {
      // The stop itself saved; only the ordering write failed.
    }
  };

  const handleDeleteStop = async (stopId: string) => {
    try {
      await deleteStop(stopId);
      setStops((prev) => prev.filter((s) => s.id !== stopId));
    } catch {
      // ignore
    }
  };

  const handleMoveStop = async (stopId: string, dir: -1 | 1) => {
    const ordered = [...stops];
    const i = ordered.findIndex((s) => s.id === stopId);
    const j = i + dir;
    if (j < 0 || j >= ordered.length) return;
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    const newOrder = ordered.map((s, idx) => ({ ...s, sort_order: idx }));
    setStops(newOrder);
    try {
      await reorderStops(dayId, ordered.map((s) => s.id));
    } catch {
      // revert on failure
      setStops(stops);
    }
  };

  const handleAddStop = async () => {
    if (!addStopName.trim() || !addStopAddress.trim()) return;
    setSavingStop(true);
    try {
      const newStop = await insertStop(dayId, {
        name: addStopName.trim(),
        address: addStopAddress.trim(),
        time: addStopTime,
        vibe_link: null,
        sort_order: stops.length,
      });
      setStops((prev) => [...prev, newStop]);
      setShowAddStop(false);
      setAddStopName('');
      setAddStopAddress('');
      setAddStopTime('15:00');
      setAddStopVibe('food');
    } catch {
      setError('Failed to add stop.');
    } finally {
      setSavingStop(false);
    }
  };

  const handleAddSavedVenue = async (venue: SavedVenue) => {
    setSavingStop(true);
    try {
      const newStop = await insertStop(dayId, {
        name: venue.name,
        address: venue.address,
        time: '15:00',
        vibe_link: venue.link,
        sort_order: stops.length,
      });
      setStops((prev) => [...prev, newStop]);
      setShowVenuePicker(false);
    } catch {
      setError('Failed to add stop.');
    } finally {
      setSavingStop(false);
    }
  };

  const handleAiSuggest = async () => {
    setAiSuggesting(true);
    setError(null);
    setAiResults([]);
    setAiSelected(new Set());
    try {
      const vibes: VenueType[] = ['food', 'activity', 'dessert', 'bar'];
      const results = await discoverSmartVenueCandidates(
        vibes,
        plan?.location ?? trip?.destination ?? '',
        savedVenues,
        60,
        dietaryPreferences.length > 0 ? dietaryPreferences : undefined,
        await fetchRecentPlanHistory().catch(() => [])
      );
      setAiResults(results);
      setAiSelected(new Set(results.map((_, i) => i)));
    } catch {
      setError('AI suggestion failed. Try adding venues manually.');
    } finally {
      setAiSuggesting(false);
    }
  };

  const handleAddAiVenues = async () => {
    const picked = aiResults.filter((_, i) => aiSelected.has(i));
    if (picked.length === 0) return;
    setSavingStop(true);
    try {
      let sortOrder = stops.length;
      for (const venue of picked) {
        const newStop = await insertStop(dayId, {
          name: venue.name,
          address: venue.address,
          time: '15:00',
          vibe_link: venue.vibe_link,
          sort_order: sortOrder++,
        });
        setStops((prev) => [...prev, newStop]);
      }
      setAiResults([]);
      setAiSelected(new Set());
    } catch {
      setError('Failed to add venues.');
    } finally {
      setSavingStop(false);
    }
  };

  const handleSaveAccommodation = async () => {
    setSavingAcc(true);
    try {
      const updated = await updatePlan(dayId, {
        accommodation_name: accName.trim() || null,
        accommodation_address: accAddress.trim() || null,
      });
      setPlan(updated);
      setEditingAccommodation(false);
    } catch {
      setError('Failed to save accommodation.');
    } finally {
      setSavingAcc(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 size={32} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !plan || !trip) {
    return (
      <div className="mx-auto min-h-screen overflow-y-auto px-6 pb-20 pt-10 text-center">
        <p className="text-destructive-text">{error ?? 'Day not found.'}</p>
        <button onClick={() => navigate(`/trip/${tripId}`)} className="btn-outline mt-4">
          Back to trip
        </button>
      </div>
    );
  }

  // Build Google Maps directions URL with all stops as waypoints
  const allAddresses: string[] = [];
  if (plan.accommodation_address) allAddresses.push(plan.accommodation_address);
  allAddresses.push(...stops.map((s) => s.address));
  const mapsOrigin = allAddresses[0] ?? plan.location;
  const mapsWaypoints = allAddresses.slice(1, 10);
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(mapsOrigin)}${
    mapsWaypoints.length > 0 ? `&waypoints=${encodeURIComponent(mapsWaypoints.join('|'))}` : ''
  }&destination=${encodeURIComponent(allAddresses[allAddresses.length - 1] ?? plan.location)}`;

  const pickerVenuePool = venuePickerCollection
    ? savedVenues.filter((v) => pickerCollectionVenueIds.includes(v.id))
    : savedVenues;
  const filteredVenues = pickerVenuePool.filter((v) => {
    const q = venueSearch.trim().toLowerCase();
    if (!q) return true;
    return v.name.toLowerCase().includes(q) || v.address.toLowerCase().includes(q) || (v.collection ?? '').toLowerCase().includes(q);
  });

  return (
    <div className="mx-auto min-h-screen overflow-y-auto px-6 pb-24 pt-8">
      <button
        onClick={() => navigate(`/trip/${tripId}`)}
        aria-label="Back" className="page-round sticky top-[calc(env(safe-area-inset-top,0px)+1rem)] z-20 mb-6 shadow-1"
      >
        <ChevronLeft size={24} aria-hidden />
      </button>

      {/* Day Header */}
      <div className="animate-fade-in rounded-lg border border-border bg-card p-5 text-card-foreground shadow-1">
        <div className="flex items-center gap-2">
          <Compass size={18} />
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{trip.name}</span>
        </div>
        <PageTitle className="mt-1">{plan.title}</PageTitle>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <CalendarDays size={15} />
            {parseLocalDate(plan.date).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin size={15} /> {plan.location}
          </span>
        </div>
      </div>

      {/* Accommodation Section */}
      <section className="mt-4">
        {editingAccommodation ? (
          <div className="rounded-lg border border-input bg-card p-4">
            <div className="mb-3 flex items-center gap-2">
              <Home size={16} className="text-muted-foreground" />
              <span className="text-sm font-semibold text-foreground">Edit Accommodation</span>
            </div>
            <input
              type="text"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="Hotel or BnB name"
              className="mb-2 w-full rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
            />
            <input
              type="text"
              value={accAddress}
              onChange={(e) => setAccAddress(e.target.value)}
              placeholder="Address"
              className="mb-3 w-full rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                onClick={handleSaveAccommodation}
                disabled={savingAcc}
                className="btn-primary btn-sm flex-1"
              >
                {savingAcc ? 'Saving...' : 'Save'}
              </button>
              <button
                onClick={() => {
                  setEditingAccommodation(false);
                  setAccName(plan.accommodation_name ?? '');
                  setAccAddress(plan.accommodation_address ?? '');
                }}
                disabled={savingAcc}
                className="flex items-center justify-center rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground transition-all active:scale-95"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setEditingAccommodation(true)}
            className="flex w-full items-center gap-3 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-input active:scale-[0.98]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <Home size={16} className="text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              {plan.accommodation_name || plan.accommodation_address ? (
                <>
                  <p className="truncate text-sm font-medium text-foreground">{plan.accommodation_name || 'Accommodation'}</p>
                  {plan.accommodation_address && (
                    <p className="truncate text-xs text-muted-foreground">{plan.accommodation_address}</p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Add where you're staying (optional)</p>
              )}
            </div>
            <span className="text-xs text-muted-foreground">Edit</span>
          </button>
        )}
      </section>

      {/* Stops */}
      <section className="mt-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-heading text-foreground">Itinerary</h2>
          <span className="text-sm text-muted-foreground">{stops.length} stop{stops.length === 1 ? '' : 's'}</span>
        </div>
        {stops.length === 0 ? (
          <p className="text-sm text-muted-foreground">No stops for this day yet. Add one below.</p>
        ) : (
          <div className="space-y-3">
            {stops.map((stop, i) => {
              const inCount = stopRsvps.filter((r) => r.stop_id === stop.id && r.status === 'in').length;
              const outCount = stopRsvps.filter((r) => r.stop_id === stop.id && r.status === 'out').length;
              return (
                <div key={stop.id}>
                  <div className="flex items-center gap-1">
                    <div className="flex flex-col">
                      <button
                        onClick={() => handleMoveStop(stop.id, -1)}
                        disabled={i === 0}
                        className="text-muted-foreground transition-all hover:text-primary-text disabled:opacity-20"
                        aria-label="Move up"
                      >
                        <ChevronLeft size={14} className="rotate-90" />
                      </button>
                      <button
                        onClick={() => handleMoveStop(stop.id, 1)}
                        disabled={i === stops.length - 1}
                        className="text-muted-foreground transition-all hover:text-primary-text disabled:opacity-20"
                        aria-label="Move down"
                      >
                        <ChevronRight size={14} className="rotate-90" />
                      </button>
                    </div>
                    <div className="flex-1">
                      <StopCard stop={stop} index={i} onSaved={handleStopSaved} />
                    </div>
                    <button
                      onClick={() => handleDeleteStop(stop.id)}
                      aria-label="Delete stop"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-destructive-text transition-all hover:bg-destructive-soft hover:text-destructive-text active:scale-90"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {(inCount > 0 || outCount > 0) && (
                    <div className="ml-10 mt-1.5 flex items-center gap-3 px-2 text-xs">
                      {inCount > 0 && (
                        <span className="flex items-center gap-1 text-success">
                          <Check size={12} /> {inCount} in
                        </span>
                      )}
                      {outCount > 0 && (
                        <span className="flex items-center gap-1 text-destructive-text">
                          <X size={12} /> {outCount} skip
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Stop Section */}
      <section className="mt-6 space-y-3">
        {/* AI Suggest */}
        <button
          onClick={handleAiSuggest}
          disabled={aiSuggesting}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-input bg-primary-soft py-3 text-sm font-medium text-foreground transition-all active:scale-[0.98] disabled:opacity-50"
        >
          {aiSuggesting ? <><Loader2 size={18} className="animate-spin" /> Finding venues...</> : <><Sparkles size={18} /> Suggest with AI</>}
        </button>

        {/* AI Results */}
        {aiResults.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">{aiResults.length} venues found nearby</p>
              <button onClick={() => { setAiResults([]); setAiSelected(new Set()); }} className="text-muted-foreground hover:text-primary-text">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-2">
              {aiResults.map((venue, idx) => {
                const isSelected = aiSelected.has(idx);
                return (
                  <button
                    key={idx}
                    onClick={() => setAiSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(idx)) next.delete(idx);
                      else next.add(idx);
                      return next;
                    })}
                    className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-all active:scale-[0.98] ${
                      isSelected ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-background opacity-60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{venue.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{venue.address}</p>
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
              onClick={handleAddAiVenues}
              disabled={savingStop || aiSelected.size === 0}
              className="btn-primary mt-3 w-full"
            >
              {savingStop ? 'Adding...' : `Add ${aiSelected.size > 0 ? aiSelected.size : ''} to Itinerary`}
            </button>
          </div>
        )}

        {/* Add Stop and From Saved buttons */}
        <div className="flex gap-3">
          <button
            onClick={() => setShowAddStop(!showAddStop)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-dashed border-border py-3 text-sm font-medium text-muted-foreground transition-all hover:border-input hover:text-primary-text active:scale-[0.98]"
          >
            <Plus size={18} /> Add Stop
          </button>
          <button
            onClick={() => setShowVenuePicker(true)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-dashed border-border py-3 text-sm font-medium text-muted-foreground transition-all hover:border-input hover:text-primary-text active:scale-[0.98]"
          >
            <MapPin size={18} /> From Saved
          </button>
        </div>

        {/* Manual Add Stop Form */}
        {showAddStop && (
          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="mb-3 text-sm font-semibold text-foreground">Add a Stop</h3>
            <input
              type="text"
              value={addStopName}
              onChange={(e) => setAddStopName(e.target.value)}
              placeholder="Venue name"
              className="mb-2 w-full rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
            />
            <input
              type="text"
              value={addStopAddress}
              onChange={(e) => setAddStopAddress(e.target.value)}
              placeholder="Address"
              className="mb-2 w-full rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
            />
            <div className="mb-3 flex items-center gap-2">
              <TimeSelect
                value={addStopTime}
                onChange={setAddStopTime}
                className="min-w-0 flex-1"
              />
              <div className="flex gap-1">
                {(['food', 'activity', 'dessert', 'bar'] as VenueType[]).map((v) => (
                  <button
                    key={v}
                    onClick={() => setAddStopVibe(v)}
                    className={`rounded-lg px-3 py-2 text-xs font-medium transition-all ${
                      addStopVibe === v ? 'bg-card text-foreground ring-2 ring-inset ring-primary' : 'border border-border bg-muted text-foreground'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleAddStop}
                disabled={savingStop || !addStopName.trim() || !addStopAddress.trim()}
                className="btn-primary btn-sm flex-1"
              >
                {savingStop ? 'Adding...' : 'Add Stop'}
              </button>
              <button
                onClick={() => setShowAddStop(false)}
                className="flex items-center justify-center rounded-lg border border-border px-4 py-2.5 text-sm text-muted-foreground transition-all active:scale-95"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Actions */}
      <div className="mt-8 space-y-3">
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline w-full"
        >
          <Navigation size={18} aria-hidden /> Directions
        </a>
      </div>

      {/* Venue Picker Modal */}
      {showVenuePicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 px-4" onClick={() => setShowVenuePicker(false)}>
          <div
            className="flex h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-border bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border p-5">
              <h2 className="text-heading text-foreground">Pick a Saved Venue</h2>
              <button onClick={() => setShowVenuePicker(false)} className="text-muted-foreground transition-colors hover:text-primary-text">
                <X size={22} />
              </button>
            </div>
            <div className="p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                <input
                  type="text"
                  value={venueSearch}
                  onChange={(e) => setVenueSearch(e.target.value)}
                  placeholder="Search venues..."
                  className="w-full rounded-md border border-input bg-card dark:bg-background py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
              {collections.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setVenuePickerCollection(null)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      !venuePickerCollection
                        ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text'
                        : 'border-border bg-background text-muted-foreground'
                    }`}
                  >
                    All
                  </button>
                  {collections.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setVenuePickerCollection(c.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                        venuePickerCollection === c.id
                          ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      <Folder size={10} /> {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4">
              {filteredVenues.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No saved venues found.</p>
              ) : (
                <div className="space-y-2">
                  {filteredVenues.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => handleAddSavedVenue(v)}
                      disabled={savingStop}
                      className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-3 text-left transition-all hover:border-input hover:bg-muted active:scale-[0.98] disabled:opacity-50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{v.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{v.address}</p>
                        {v.collection && (
                          <span className="mt-1 inline-block rounded-full border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                            {v.collection}
                          </span>
                        )}
                      </div>
                      <Plus size={18} className="shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
