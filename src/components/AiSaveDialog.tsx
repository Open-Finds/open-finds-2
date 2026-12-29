import { TalkingQuokka } from './Quokka';
import { DrawnTick } from './DrawnTick';
import { linkSteps, type AiSaveStep } from '../lib/aiSaveSteps';
import { AiSaveSteps } from './AiSaveSteps';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ImagePlus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { identifySharedVenue, saveSharedVenue, type ExtractedVenueItem, type SharedVenue, type SharedVenueProgress, type SharedVenueResult, type VenueRow } from '../lib/aiSave';
import { addVenueToCollection, signOut, updateSavedVenue, type SavedVenue } from '../lib/supabase';
import { NO_CAPTION_MESSAGE, UserFacingError } from '../lib/openai';
import { codeForMessage, PROVIDER_CODES, withCode, type AiSaveErrorCode } from '../lib/aiSaveErrors';
import { ProviderUnavailableError, waitText } from '../lib/providerErrors';
import { hasStreetNumber, isGoogleMapsLink, searchGooglePlaces } from '../lib/apiKeys';
import { isBareStreet } from '../lib/venueEvidence';
import { quietLocation } from '../lib/geolocation';
import { readProgress, writeProgress } from '../lib/progressStore';
import { fallbackImage } from '../lib/publicRecommendation.js';
import { findInInbox, hasUserWork, putInInbox, removeFromInbox, storedResult, type AiSaveItem } from '../lib/aiSaveInbox';
import { attemptIdFor } from '../lib/attemptId';
import { AiSavePhoto } from './AiSavePhoto';
import { AiSaveWaiting } from './AiSaveWaiting';
import { QuickSharePanel } from './QuickSharePanel';

const isVerified = (venue: { lat?: number | null; lon?: number | null }) => venue.lat != null && venue.lon != null;
import { AddToCollection } from './AddToCollection';
import { MdAddToPlan } from './MdAddToPlan';
import { MdPlanButton } from './MdPlanButton';
import { QuickEventDialog } from './MdQuickActions';
import { resolveMessage } from '../lib/shareMessage';
import { useSamePlaceCheck } from './SamePlaceCheck';
import { ScreenshotSaveDialog } from './ScreenshotSaveDialog';
import { CreatePlanButton, type PlanVenues } from './PlanVenuesDialog';
import { MAX_SCREENSHOTS } from '../lib/aiSaveScreenshots';
import { shrinkImages } from '../lib/screenshotImages';
import { AiSaveFeedback, type FeedbackValue } from './AiSaveFeedback';
import { isNoCaption, NO_CAPTION_SHOTS, NOT_FOUND_SHOTS, screenshotTip } from '../lib/screenshotTips';
import { captionFromShare } from '../lib/openai';
import { describeLink, foundByFrom, recordAiSaveError, recordAiSaveResult, recordAiSaveSearch, recordAiSaveStart, type Outcome, type SearchOutcome, type VenueRating } from '../lib/aiSaveResults';
import { VenueRowEditor } from './VenueRowEditor';
import { TypeTag } from './CategoryChips';
import { UnconfirmedAddressMark } from './UnconfirmedAddressMark';
import { cn } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_LAYOUT, isOn, useMdSettings } from '../lib/mdSettings';
import { AdvancedQuickShareButton, CollectionChooser, LayoutPicker, MdQuickSharePanel, PlanWhileReading } from './MdShareExtras';

/** What the user sees when AI Save could not run. Manual entry and saving stay available in every case. */
/** Sites whose posts often show the venue only in the video or photos, where screenshots are the backup. */
const SCREENSHOT_SITES = new Set(['instagram', 'tiktok', 'facebook']);

const serviceProblem = {
  auth: "You've been signed out on this phone, maybe because you signed out on another device. Sign in again to use AI Save, or enter the details yourself.",
  busy: 'AI Save is busy with another request. Try again in a moment, or enter the details yourself.',
  duplicate: 'These exact details were already checked. Change something and verify again, or save them as entered.',
  limit: 'AI Save has reached its limit for now. Try again later, or enter the details yourself.',
  unavailable: 'AI Save is temporarily unavailable. Try again, or enter the details yourself.',
  unreachable: "Can't reach The Unsaved's server. Check your internet connection and try again, or enter the details yourself.",
  attempt_expired: 'This attempt timed out. Try again to start a fresh one, or enter the details yourself.',
  attempt_limit: 'This attempt made too many requests. Try again to start a fresh one, or enter the details yourself.',
} as const;

/** A venue is verified when it is a Google place: it has the coordinates Google gave. Anything else came from the post. */

/** The one line under an unverified venue, in plain words. A venue with no street gets a different line. */
function unverifiedNote(venue: { address: string }): string {
  return hasStreetNumber(venue.address)
    ? 'Address not checked on Google. Verify before you go!'
    : 'Area only, not checked on Google. Verify before you go!';
}

/** Shown on a venue Google found that the post itself never names: the AI found it somewhere else, so it may be the wrong place. */
const notMentionedLine = "Not mentioned in the post. Check it's the right place before saving.";

/** Shown when what was found is only a street (see isBareStreet): the venue on it still needs its name. */
const bareStreetLine = "This looks like a street, not a venue. Tap Edit to add the venue's name.";

/** What to check before saving a venue AI Save found, if anything. Such a venue never starts ticked. */
function venueWarning(venue: { name: string; address: string }, mentioned: boolean | undefined): string | undefined {
  return isBareStreet(venue.name, venue.address) ? bareStreetLine : mentioned === false ? notMentionedLine : undefined;
}

function WarningNote({ text }: { text: string }) {
  return <span className="flex items-start gap-1 text-xs text-warning">
    <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden="true" /><span>{text}</span>
  </span>;
}

export function AiSaveDialog({ link, sharedText, onClose, onPlan, onOpenPlan, compact = false, initialProgress, onProgress, onSaved, onBackground, onReady, onWorking, closeRequest = 0, stored }: {
  link: string;
  /** The text that came with the link when it was shared (TikTok puts the caption beside the link). */
  sharedText?: string;
  onClose: () => void;
  onPlan: PlanVenues;
  /** MD's Settings, tracker 17: open a plan that was made here. */
  onOpenPlan?: (planId: string) => void;
  compact?: boolean;
  initialProgress?: SharedVenueProgress;
  onSaved?: () => void;
  onProgress?: (progress: SharedVenueProgress) => void;
  /** Android: put the share screen behind the other app while the search carries on. False when it cannot notify. */
  onBackground?: () => Promise<boolean>;
  /** Android: a search that was sent to the background has finished. `saved`: MD's Settings saved it for you. */
  onReady?: (found: boolean, saved?: boolean) => void;
  onWorking?: (working: boolean) => void;
  /** Rises each time the phone's back button asks to close while a search is running. */
  closeRequest?: number;
  /** A result opened again from Notifications: shown as it was found, without searching again. */
  stored?: AiSaveItem;
}) {
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  // "Already saved?": an old save of the same place is updated, kept or saved again, never copied silently (21 Dec 2026).
  const samePlace = useSamePlaceCheck();
  const checkedSave = (venue: SharedVenue, saveLink: string) => samePlace.guard(
    { name: venue.name, address: venue.address, lat: venue.lat, lon: venue.lon, venue_id: venue.knownVenueId ?? null, verified: isVerified(venue) || !!venue.knownVenueId },
    () => saveSharedVenue(venue, saveLink),
  );
  const [saved, setSaved] = useState<SavedVenue>();
  const [venue, setVenue] = useState<SharedVenue>();
  const [candidates, setCandidates] = useState<ExtractedVenueItem[]>([]);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [type, setType] = useState<SavedVenue['type']>('food');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<AiSaveErrorCode>();
  /** Shows an error with its code and records the code on this attempt, so we can look it up (ai_save_results.error_code). */
  const fail = (text: string, code: AiSaveErrorCode) => {
    setError(withCode(text, code));
    setErrorCode(code);
    const attemptId = progress.current.attemptId;
    if (attemptId) void Promise.resolve(recordAiSaveError({ attemptId, code })).catch(() => undefined);
  };
  const [issue, setIssue] = useState<SharedVenueResult['issue']>();
  /** Coordinates of a Google place the user chose from the list or a search. Cleared as soon as the text is edited by hand. */
  const [position, setPosition] = useState<{ lat: number; lon: number }>();
  const [placeQuery, setPlaceQuery] = useState('');
  const [searching, setSearching] = useState(false);
  /** The user chose "None of these match": show the details form and the search box instead of the choices. */
  const [manual, setManual] = useState(false);
  /** Which Google place is selected in the Confirm the venue list. */
  /** The Google places ticked in Confirm the venue: one, or several branches to save together (21 Dec 2026). */
  const [chosen, setChosen] = useState<number[]>([]);
  /** Google places for the Confirm the venue list. Never what the AI read. */
  const [choices, setChoices] = useState<ExtractedVenueItem[]>([]);
  const [sharing, setSharing] = useState(false);
  /** The venue of the list being shared, and the ones already shared: after each share the list comes back (founder, 23 Dec 2026). */
  const [sharingRow, setSharingRow] = useState<number>();
  const [sharedRows, setSharedRows] = useState<ReadonlySet<number>>(new Set());
  /** The message typed in MD's own Quick Share, kept while its window goes back and forth. */
  const [message, setMessage] = useState('');
  /** A post that names several venues: each one, to tick and save. */
  const [rows, setRows] = useState<VenueRow[]>();
  /** What is shown came from The Unsaved's own venues (same post, or the venue's account), with no AI. */
  const [known, setKnown] = useState(false);
  /** How the known venue was found: by the venue's account (before any AI) or by the name the AI read; unsure: name alone. */
  const [knownHow, setKnownHow] = useState<{ from: 'account' | 'name'; unsure: boolean }>({ from: 'account', unsure: false });
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  /** In a browser, closed while still searching: out of the way until the result is ready. */
  const [hidden, setHidden] = useState(false);
  /** A line shown when closing could not carry on in the background. */
  const [notice, setNotice] = useState('');
  const background = useRef<'asking' | 'waiting' | 'refused'>();
  const working = useRef(true);
  const found = useRef(false);
  /** The person's like or dislike on each venue (kept in a ref too, so a later write never loses it). */
  const [ratings, setRatings] = useState<Record<number, VenueRating>>({});
  const ratingsRef = useRef<Record<number, VenueRating>>({});
  /** The venue in the list being edited. */
  const [editingRow, setEditingRow] = useState<number>();
  /** Signals that need no tap, for the success rate: the result was edited, "None of these match" was used, a caption was pasted. */
  const signals = useRef({ edited: false, none: false, pasted: false });
  /** AI Save's first answer for this post, kept so a correction records what was changed. */
  const aiAnswer = useRef<{ name: string; address: string }>();
  const lastOutcome = useRef<{ outcome: Outcome; savedId?: string; name?: string; address?: string; count: number }>();
  const dialogId = useRef(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : '00000000-0000-4000-8000-000000000000');
  const openedAt = useRef(Date.now());
  const shownMs = useRef<number>();
  const [savedRows, setSavedRows] = useState<Record<number, SavedVenue>>({});
  /** Venues of the list found through "Search by name", in the order found: shown after the others, where the user searched. */
  const [searchedRows, setSearchedRows] = useState<number[]>([]);
  /** Places found by the user's own search that are ticked to save together (two or more: "Save selected"). */
  const [pickedPlaces, setPickedPlaces] = useState<number[]>([]);
  /** The waiting result under Notifications: what AI Save found, plus what the user has since saved, edited or rated. */
  const draft = useRef<AiSaveItem | undefined>(stored);
  const shownResult = useRef<SharedVenueResult>();
  const savedRef = useRef<Record<number, SavedVenue>>({});
  /** Everything here is saved, so it no longer waits under Notifications. */
  const finishedWith = useRef(false);
  /** When every venue of the list was saved: it stays under Notifications for a day after that. */
  const doneAt = useRef(stored?.doneAt);
  const progress = useRef<SharedVenueProgress>(initialProgress ?? stored?.progress ?? {});
  const startedAt = useRef(stored?.at ?? Date.now());
  /** Progress handed in by the caller wins over progress kept on the phone. Read once, when the dialog opens. */
  const hadInitialProgress = useRef(initialProgress !== undefined || stored?.progress !== undefined);
  const progressListener = useRef(onProgress);
  progressListener.current = onProgress;
  const job = useRef<{ attempt: number; promise: ReturnType<typeof identifySharedVenue> }>();
  /** When nothing could be confirmed, Google is searched once on its own so the user can tap a place instead of typing. */
  const autoSearch = useRef<(query: string) => void>();
  const autoSearched = useRef(false);
  /** Nothing could be found from the link (and the service itself was fine): offer to read screenshots instead. */
  const [offerShots, setOfferShots] = useState<false | 'no_caption' | 'not_found'>(false);
  /** Screenshots the user picked: read on their own screen (ScreenshotSaveDialog). */
  const [shots, setShots] = useState<{ images: string[]; count: number }>();
  const [readingShots, setReadingShots] = useState(false);
  const shotInput = useRef<HTMLInputElement>(null);
  /** When this attempt's search started (only the first search of a fresh attempt is timed and recorded). */
  const searchStarted = useRef<number>();
  /** The person saved from screenshots in this attempt. */
  const usedShots = useRef(false);
  /** MD's Settings (michael-apk): Michael's features, each off unless switched on. */
  const { session } = useAuth();
  const { settings: md } = useMdSettings(session?.user.id);
  const mdRef = useRef(md);
  mdRef.current = md;
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const collectionsRef = useRef<string[]>([]);
  // Tracker 13 offers them on every save; tracker 6 only while reading.
  const collectionsAlways = isOn(md, 'collectionEverywhere');
  const pickCollections = collectionsAlways || isOn(md, 'collectionWhileReading');
  collectionsRef.current = pickCollections ? collectionIds : [];
  /** Tracker 17: the venue whose plan is being checked before it is shared. */
  const [planFirst, setPlanFirst] = useState<SharedVenue>();
  const [planQueued, setPlanQueued] = useState(false);
  const planRef = useRef(false);
  planRef.current = isOn(md, 'planWhileReading') && planQueued;
  const [layoutId, setLayoutId] = useState(DEFAULT_LAYOUT.id);
  const [showLayouts, setShowLayouts] = useState(false);
  /** Venues MD's Settings saved without a tap (background save or a collection picked while reading). */
  const autoSaved = useRef(0);
  /** What it is doing, read from `progress` on a timer: the share window over another app may never get animation frames. */
  const stepsNow = (stopped = false) => linkSteps(progress.current, { mapsLink: isGoogleMapsLink(link), stopped });
  const [steps, setSteps] = useState(stepsNow);
  /** Where it stopped, when nothing came of it. */
  const [stoppedAt, setStoppedAt] = useState<AiSaveStep[] | null>(null);
  useEffect(() => {
    if (!busy) return;
    setStoppedAt(null); setSteps(stepsNow());
    const timer = setInterval(() => setSteps((was) => { const now = stepsNow(); return JSON.stringify(now) === JSON.stringify(was) ? was : now; }), 200);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  useEffect(() => {
    let active = true;
    if (job.current?.attempt !== attempt) {
      job.current = {
        attempt,
        promise: (async () => {
          // The same link shared again, after saving or rating some of its venues: open it as it was left.
          if (attempt === 0 && !stored) {
            const waiting = await findInInbox(link);
            if (waiting && hasUserWork(waiting)) {
              draft.current = waiting;
              startedAt.current = waiting.at;
              doneAt.current = waiting.doneAt;
              progress.current = waiting.progress ?? {};
            }
          }
          const kept = attempt === 0 && draft.current?.finished ? storedResult(draft.current) : undefined;
          if (kept) {
            progress.current.attemptId ??= await attemptIdFor(link).catch(() => undefined);
            return kept;
          }
          // Listed under Notifications from the start, so a search that is cut off is not lost.
          void putInInbox({ link, sharedText, at: startedAt.current = Date.now(), finished: false });
          // Sharing the same link again, soon after, picks up where it stopped (the overlay closes when you switch apps).
          if (attempt === 0 && !hadInitialProgress.current) {
            const earlier = await readProgress(link);
            if (earlier) progress.current = earlier;
          }
          // Counted from the moment it starts, so a search that finds nothing still shows in the success rate.
          if (attempt === 0) {
            progress.current.attemptId ??= await attemptIdFor(link).catch(() => undefined);
            if (progress.current.attemptId) {
              searchStarted.current = Date.now();
              // Tracking never gets in the way of the search.
              void Promise.resolve(recordAiSaveStart({ attemptId: progress.current.attemptId, link })).catch(() => undefined);
            }
          }
          // The caption TikTok sent with the link, read from the phone: used when the server cannot read the post.
          if (sharedText?.trim() && !progress.current.candidates && !progress.current.identification?.sharedText) {
            progress.current.identification = { ...progress.current.identification, sharedText };
          }
          return identifySharedVenue(link, progress.current);
        })(),
      };
    }
    void job.current.promise.then(async result => {
      if (!active) return;
      shownResult.current = result;
      const earlier = attempt === 0 ? draft.current : undefined;
      if (earlier) {
        savedRef.current = earlier.saved ?? {};
        ratingsRef.current = earlier.ratings ?? {};
        setSavedRows(savedRef.current);
        setRatings(ratingsRef.current);
        const done = Object.values(savedRef.current);
        if (done.length) lastOutcome.current = { outcome: 'multiple', savedId: done[0].id, name: done[0].name, count: done.length };
      }
      if (result.saved) {
        setSaved(result.saved);
        finishedWith.current = true;
        void removeFromInbox(link);
      } else {
        // It waits under Notifications until it is saved or removed.
        void putInInbox({
          link, sharedText, at: startedAt.current, finished: true, result, progress: progress.current,
          saved: savedRef.current, ratings: ratingsRef.current, resultId: earlier?.resultId, doneAt: doneAt.current,
        });
      }
      // A venue the post names, still to be checked, counts as found: the phone and Notifications should say so.
      found.current = !!(result.saved || result.venue || result.rows?.length || result.choices?.length
        || (result.issue?.reason === 'needs_review' && result.candidates.length));
      progressListener.current?.(progress.current);
      void writeProgress(link, progress.current);
      setRows(result.rows);
      setSearchedRows([]);
      setKnown(!!result.known);
      setKnownHow({ from: result.knownFrom ?? 'account', unsure: !!result.unsure });
      // Venues Google confirmed, and that the post itself names, start ticked; the rest are the user's choice.
      setTicked(new Set((result.rows ?? []).flatMap((row, index) => row.verified && !venueWarning(row.venue, row.mentioned) && row.venue.address.trim() ? [index] : [])));
      setVenue(result.venue);
      setCandidates(result.candidates);
      setPickedPlaces([]);
      const candidate = result.venue ?? result.candidates[0];
      if (!aiAnswer.current && candidate?.name?.trim()) aiAnswer.current = { name: candidate.name, address: candidate.address ?? '' };
      setName(candidate?.name ?? '');
      setAddress(candidate?.address ?? '');
      setType(candidate?.type ?? 'food');
      setEditing(!result.venue);
      setIssue(result.issue);
      setManual(false);
      // Best match first. Preselect it unless the choices are only Google's closest results.
      setChoices(result.choices ?? []);
      const choosable = (result.choices?.length ?? 0) > 0 && (result.issue?.reason === 'ambiguous' || result.issue?.reason === 'no_match');
      setChosen(choosable && !result.issue?.weak ? [0] : []);
      await mdFinish.current(result);
      // A search box that starts with the name we read, and is empty when we read none. The creator's handle is
      // who posted it, not what it is about, so it is never used to fill the box.
      // A post that names only an area: the search starts from "<area> walk", never the area itself (see areaResult).
      const areaOnly = result.issue?.areaOnly;
      setPlaceQuery(areaOnly ? areaOnly.search : progress.current.candidates?.[0]?.name ?? '');
      // Nothing confirmed and no Google places to pick from, but the post named a venue: ask Google once, by that name and
      // whatever place the post gave, and show the results to tap. Never from the creator's handle (that finds unrelated places),
      // and never when the service itself is the problem.
      const named = progress.current.candidates?.[0];
      const serviceDown = !!result.issue?.reason && (result.issue.reason in serviceProblem || result.issue.reason === 'testing_limit');
      if (!areaOnly && !result.venue && !result.rows && !result.saved && !result.choices?.length && named?.name && !serviceDown && !autoSearched.current) {
        autoSearched.current = true;
        const query = [named.name, named.address].filter(Boolean).join(', ');
        setPlaceQuery(query);
        autoSearch.current?.(query);
      }
      // Only when nothing at all was read: a venue the AI did read keeps its own message and the search box.
      const offer = !areaOnly && !found.current && !serviceDown && !result.saved && !result.candidates.some(item => item.name?.trim());
      setOfferShots(offer && (isNoCaption(result.issue?.cause) ? 'no_caption' : 'not_found'));
      if (searchStarted.current !== undefined && progress.current.attemptId) {
        const reason = result.issue?.reason;
        const searchOutcome: SearchOutcome = result.saved ? 'already_saved'
          : reason === 'testing_limit' || reason === 'limit' || reason === 'attempt_limit' ? 'limit'
          : serviceDown ? 'service_problem'
          : found.current || result.candidates.some(item => item.name?.trim()) ? 'found'
          : isNoCaption(result.issue?.cause) ? 'no_caption' : 'not_found';
        const identification = progress.current.identification;
        void Promise.resolve(recordAiSaveSearch({
          attemptId: progress.current.attemptId, searchOutcome,
          foundBy: foundByFrom(identification?.metadata, captionFromShare(identification?.sharedText ?? sharedText), false),
          aiVenueName: aiAnswer.current?.name, aiVenueAddress: aiAnswer.current?.address,
          venueCount: result.rows?.length ?? (candidate ? 1 : 0), durationMs: Date.now() - searchStarted.current,
          fromOurVenues: progress.current.fromOurVenues ?? 0, usedWebSearch: !!progress.current.searched,
        })).catch(() => undefined);
        searchStarted.current = undefined;
      }
      // The list stays, with the step it stopped at, when there is nothing to choose from.
      const nothing = !found.current && !areaOnly && !result.choices?.length;
      const ended = nothing ? stepsNow(true) : null;
      setStoppedAt(ended?.some((step) => step.state === 'stopped') ? ended : null);
      // The screenshot offer says what happened, in its own words.
      if (offer) { setError(''); return; }
      if (!result.issue) return;
      const { stage, cause, retryable, reason, retryAfterSeconds } = result.issue;
      // A service problem is never worded as a verdict on the venue.
      if (reason === 'testing_limit') fail(typeof retryAfterSeconds === 'number'
        ? `You've reached the testing limit. Try again in ${waitText(retryAfterSeconds)}.`
        : "You've reached the testing limit. Try again later.", 'TESTING-LIMIT');
      else if (reason && reason in serviceProblem) fail(serviceProblem[reason as keyof typeof serviceProblem], PROVIDER_CODES[reason as keyof typeof serviceProblem]);
      else if (areaOnly) {
        if (result.choices?.length) setError('');
        else fail(`This post doesn't name the place, only the area (${areaOnly.area}). Search for it below, or enter the details yourself.`, 'AREA-ONLY');
      }
      else if (reason === 'needs_review') fail('We found this from the link but could not confirm it automatically. Check the details, then tap Verify details.', 'NEEDS-REVIEW');
      // With choices to show, the Confirm the venue list says what happened; no error line is needed.
      else if (reason === 'ambiguous' || (reason === 'no_match' && result.choices?.length)) setError('');
      else if (reason === 'no_match') fail('Google Places could not match this exact venue. Search for it below, or save it as entered.', 'NO-MATCH');
      else if (stage === 'lookup') fail('Could not check your saved venues. Try again or enter the details.', 'LOOKUP-FAILED');
      else if (stage === 'verify') {
        if (retryable) fail('Place verification is temporarily unavailable. Try again or enter the details.', 'CHECK-DOWN');
        else fail('Could not verify one exact venue. Check the name and location before saving.', 'NOT-ONE-VENUE');
      }
      else if (cause instanceof UserFacingError) fail(cause.message, codeForMessage(cause.message, NO_CAPTION_MESSAGE));
      else fail('Could not identify a venue from this link. Try again or enter the details.', 'NOT-IDENTIFIED');
    }).finally(() => { shownMs.current ??= Date.now() - openedAt.current; if (active) setBusy(false); });
    return () => { active = false; };
  }, [attempt, link, sharedText, stored]);

  /** The latest callbacks, for effects that must run only when the search state changes. */
  const phone = useRef({ onReady, onWorking });
  phone.current = { onReady, onWorking };
  const announce = () => {
    background.current = undefined;
    // Called exactly as before unless MD's Settings saved something in the background.
    if (autoSaved.current > 0) phone.current.onReady?.(found.current, true);
    else phone.current.onReady?.(found.current);
  };

  useEffect(() => {
    working.current = busy;
    phone.current.onWorking?.(busy);
    if (busy) return;
    setHidden(false);
    setNotice('');
    if (background.current === 'waiting') announce();
    else if (background.current === 'refused') background.current = undefined;
  }, [busy]);

  /** The X, a tap outside and the back button all close. While searching, the search carries on. */
  const close = async () => {
    if (!working.current) return onClose();
    if (!onBackground) return setHidden(true);
    if (background.current === 'asking') return;
    if (background.current === 'refused') {
      // The user chose to cancel this search.
      void removeFromInbox(link);
      return onClose();
    }
    background.current = 'asking';
    if (isOn(mdRef.current, 'backgroundSave')) {
      // Michael's tracker 3: say what will happen before the pop-up goes behind the other app.
      setNotice('Venue will be saved in the background and you will receive a notification.');
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
    const moved = await onBackground().catch(() => false);
    if (!moved) {
      background.current = 'refused';
      setNotice('AI Save could not move to the background. Close again to cancel this search.');
      return;
    }
    background.current = 'waiting';
    // The search can finish while the phone is still asking about notifications.
    if (!working.current) announce();
  };
  const closer = useRef(close);
  closer.current = close;
  const firstRequest = useRef(closeRequest);
  useEffect(() => {
    if (closeRequest !== firstRequest.current) void closer.current();
  }, [closeRequest]);

  const retryLookup = () => {
    setBusy(true);
    setError('');
    retry(value => value + 1);
  };

  /**
   * The tags the AI read for this post (cuisine, dietary, category). They belong to the venue the post is about:
   * kept for a Google place picked for it or the same name, dropped for a venue typed in from scratch.
   */
  const readTags = (venueName: string, fromGoogle: boolean): string[] => {
    const first = progress.current.candidates?.[0];
    return first && (fromGoogle || first.name.trim().toLowerCase() === venueName.trim().toLowerCase()) ? first.tags : [];
  };

  /**
   * "Not here? Search by name": the venue we have was found by its name alone, and it is not the one. The search box opens with
   * the name already in it and runs once; nothing is saved until the user picks a place.
   */
  const searchByName = () => {
    const query = venue?.name ?? '';
    signals.current.edited = true;
    setKnown(false);
    setVenue(undefined);
    setPosition(undefined);
    setEditing(true);
    setError('');
    setPlaceQuery(query);
    if (query) autoSearch.current?.(query);
  };

  /** The venues already known are not what the post is about: ask the AI, as for a post never saved before. */
  const searchWithAi = () => {
    progress.current = { ...progress.current, known: undefined, skipKnown: true, branchRows: undefined, branchesChecked: undefined };
    setKnown(false);
    setRows(undefined);
    setVenue(undefined);
    retryLookup();
  };

  const verifyCorrection = () => {
    progress.current = {
      checkedSaved: true,
      candidates: [{ name: name.trim(), address: address.trim(), type, order: 1, tags: readTags(name, !!position) }],
    };
    setIssue({ stage: 'verify', retryable: true });
    retryLookup();
  };

  /** The results row for this attempt. A reopened draft keeps writing to the row it started. */
  const resultId = () => draft.current?.resultId ?? progress.current.attemptId ?? dialogId.current;

  /** Keeps the waiting result up to date, so closing (to check Google Maps, say) loses nothing. */
  const keepDraft = (change: { rows?: VenueRow[] } = {}) => {
    if (!shownResult.current || finishedWith.current) return;
    if (change.rows) shownResult.current = { ...shownResult.current, rows: change.rows };
    void putInInbox({
      link, sharedText, at: startedAt.current, finished: true, result: shownResult.current, progress: progress.current,
      saved: savedRef.current, ratings: ratingsRef.current, resultId: resultId(), doneAt: doneAt.current,
    });
  };

  /** The venue here is saved: it stops waiting under Notifications. */
  const dropDraft = () => {
    finishedWith.current = true;
    void removeFromInbox(link);
  };

  /** Writes (or updates) this attempt's row for the success rate. Never blocks or fails the save. */
  const sendResult = () => {
    try {
      const last = lastOutcome.current;
      const identification = progress.current.identification;
      const { platform, postKind } = describeLink(identification?.metadata?.url || link);
      const outcome = last?.outcome ?? 'not_saved';
      const found = foundByFrom(identification?.metadata, captionFromShare(identification?.sharedText ?? sharedText), signals.current.pasted);
      void Promise.resolve(recordAiSaveResult({
        attemptId: resultId(),
        platform, postKind, link,
        outcome,
        foundBy: outcome === 'manual' ? 'manual' : found,
        venueName: last?.name, venueAddress: last?.address, venueCount: last?.count ?? 1, savedVenueId: last?.savedId,
        aiVenueName: aiAnswer.current?.name, aiVenueAddress: aiAnswer.current?.address,
        edited: signals.current.edited, usedNoneOfThese: signals.current.none, usedPastedCaption: signals.current.pasted,
        durationMs: shownMs.current,
        usedScreenshots: usedShots.current,
        venueRatings: Object.keys(ratingsRef.current).length ? Object.values(ratingsRef.current) : undefined,
      })).catch(() => undefined);
    } catch {
      // Tracking is never allowed to get in the way of saving a venue.
    }
  };

  const logResult = (outcome: Outcome, extra: { savedId?: string; name?: string; address?: string; count?: number } = {}) => {
    lastOutcome.current = { outcome, savedId: extra.savedId, name: extra.name, address: extra.address, count: extra.count ?? 1 };
    sendResult();
  };

  /** Screenshots picked from the gallery: shrunk, then read on their own screen. */
  const pickShots = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    setReadingShots(true);
    void shrinkImages(files, MAX_SCREENSHOTS).then(images => {
      if (images.length) setShots({ images, count: files.length });
      else fail("We couldn't open those pictures. Try other screenshots.", 'PICTURES-FAILED');
    }).finally(() => setReadingShots(false));
  };

  const rate = (index: number, rated: { name: string; address: string }, value: FeedbackValue) => {
    ratingsRef.current = { ...ratingsRef.current, [index]: { name: rated.name, address: rated.address, ...value } };
    setRatings(ratingsRef.current);
    sendResult();
    keepDraft();
  };

  /** Set once the user types in the name or address box, so a search that finishes later leaves them alone. */
  const typed = useRef(false);

  /** Change location: Google places for what the user typed. Choosing one is still a separate Save. */
  const searchPlaces = async (automatic?: string) => {
    const query = (automatic ?? placeQuery).trim();
    if (!query || searching) return;
    setSearching(true);
    // An automatic search keeps the message already on screen; only a search the user asked for replaces it.
    if (automatic === undefined) setError('');
    try {
      // Ranked near the phone when location is already allowed (never asks), so "Boulangerie de Saigon" finds the local one.
      const found = await searchGooglePlaces(query, progress.current.attemptId, await quietLocation());
      if (found.length || automatic === undefined) {
        setPickedPlaces([]);
        setCandidates(found.map((place, index) => ({
          name: place.name, address: place.address, type: place.type ?? 'food', order: index + 1, tags: [], lat: place.lat, lon: place.lon,
          venueToken: place.venueToken,
        })));
      }
      // The post names the venue but no street: when exactly one Google place has that name, fill the empty boxes
      // with it. The user still checks it and saves. Never over anything typed, and never between two branches.
      const named = progress.current.candidates?.[0];
      if (automatic !== undefined && named && !named.address.trim()) {
        const sameName = (value: string) => value.trim().toLowerCase() === named.name.trim().toLowerCase();
        const matches = found.filter(place => sameName(place.name));
        if (matches.length === 1 && !typed.current) {
          const [place] = matches;
          setName(place.name);
          setAddress(place.address);
          setType(place.type ?? named.type);
          setPosition(place.lat != null && place.lon != null ? { lat: place.lat, lon: place.lon } : undefined);
        }
      }
      if (!found.length && automatic === undefined) fail('Google Places found nothing for that search. Try another name, or save it as entered.', 'SEARCH-NOTHING');
    } catch (cause) {
      if (automatic === undefined) {
        if (cause instanceof ProviderUnavailableError && cause.reason in serviceProblem) {
          fail(serviceProblem[cause.reason as keyof typeof serviceProblem], PROVIDER_CODES[cause.reason]);
        } else fail('Place search is temporarily unavailable. Try again, or enter the details yourself.', 'SEARCH-DOWN');
      }
    } finally {
      setSearching(false);
    }
  };
  autoSearch.current = query => { void searchPlaces(query); };

  /** Confirm & Save: save the Google place the user picked, with its coordinates, then show the usual actions. */
  const confirmChoice = async () => {
    const picked = chosen.length === 1 ? choices[chosen[0]] : undefined;
    if (!picked || picked.lat == null || picked.lon == null || saving) return;
    setSaving(true);
    setError('');
    try {
      const details: SharedVenue = {
        name: picked.name, address: picked.address, type: picked.type, link, lat: picked.lat, lon: picked.lon, tags: readTags(picked.name, true),
        venueToken: picked.venueToken,
      };
      const row = await checkedSave(details, link);
      if (!row) return;
      dropDraft();
      setSaved(row);
      void afterSaved(row.id);
      onSaved?.();
      logResult('chosen', { savedId: row.id, name: row.name, address: row.address });
      setVenue(details);
      setEditing(false);
      setIssue(undefined);
    } catch {
      fail('Could not save this venue. Try again.', 'SAVE-FAILED');
    } finally {
      setSaving(false);
    }
  };

  const save = async (details: SharedVenue) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const row = saved
        ? await updateSavedVenue(saved.id, {
          name: details.name, address: details.address, type: details.type,
          lat: details.lat ?? null, lon: details.lon ?? null,
        })
        : await checkedSave(details, details.link ?? link);
      if (!row) return;
      dropDraft();
      setSaved(row);
      if (!saved) void afterSaved(row.id);
      onSaved?.();
      // From the details form: a Google place picked by searching, or typed by hand. Otherwise what AI Save found.
      logResult(editing ? (position ? 'searched' : 'manual') : (isVerified(details) ? 'confirmed' : 'unconfirmed'), { savedId: row.id, name: row.name, address: row.address });
      // Every save, verified or not, shows the saved venue with Save, Quick Share and Create plan.
      setVenue(details);
      setEditing(false);
      setIssue(undefined);
    } catch {
      fail('Could not save this venue. Try again.', 'SAVE-FAILED');
    } finally {
      setSaving(false);
    }
  };

  /** MD's Settings, tracker 6: a venue just saved goes into the collections picked while it was being found. */
  const afterSaved = async (venueId: string) => {
    await Promise.all(collectionsRef.current.map(id => addVenueToCollection(id, venueId).catch(() => undefined)));
  };

  /**
   * MD's Settings, trackers 3, 5 and 6, once the search finishes: save a confirmed venue when the pop-up was closed to keep
   * scrolling (background save) or collections were picked, then open the planner if a plan was asked for. Never saves a venue
   * that still needs checking: that waits under Notifications as usual.
   */
  const mdFinish = useRef<(result: SharedVenueResult) => Promise<void>>(async () => undefined);
  mdFinish.current = async (result: SharedVenueResult) => {
    const closed = background.current === 'waiting' && isOn(mdRef.current, 'backgroundSave');
    const picked = collectionsRef.current.length > 0;
    let planVenue: SharedVenue | undefined = result.venue;
    try {
      if (result.saved) {
        if (picked) await afterSaved(result.saved.id);
      } else if (closed || picked) {
        if (result.venue && (isVerified(result.venue) || result.known)) {
          const row = await saveSharedVenue(result.venue, link);
          dropDraft();
          setSaved(row);
          onSaved?.();
          logResult(isVerified(result.venue) ? 'confirmed' : 'unconfirmed', { savedId: row.id, name: row.name, address: row.address });
          await afterSaved(row.id);
          autoSaved.current += 1;
        } else if (result.rows?.length) {
          const done: Record<number, SavedVenue> = { ...savedRef.current };
          for (const [index, row] of result.rows.entries()) {
            if (done[index] || !row.verified || row.mentioned === false || !row.venue.address.trim()) continue;
            try {
              done[index] = await saveSharedVenue(row.venue, link);
              await afterSaved(done[index].id);
              autoSaved.current += 1;
              planVenue ??= row.venue;
            } catch { /* left ticked to save by hand */ }
          }
          savedRef.current = done;
          setSavedRows(done);
          if (result.rows.every((_, index) => done[index])) dropDraft();
          if (autoSaved.current) {
            onSaved?.();
            const first = Object.values(done)[0];
            logResult('multiple', { name: first?.name, address: first?.address, count: Object.keys(done).length, savedId: first?.id });
          }
        }
      }
    } catch {
      // Nothing is lost: the result still waits under Notifications to save by hand.
    }
    if (planRef.current && planVenue) {
      planRef.current = false;
      setPlanQueued(false);
      onPlan(planVenue);
    }
  };

  const toggleRow = (index: number) => setTicked(current => {
    const next = new Set(current);
    if (!next.delete(index)) next.add(index);
    return next;
  });

  /** "Is this it?": the user accepts Google's closest place for a venue Google did not confirm. It becomes that place, ticked. */
  const acceptSuggestion = (index: number) => {
    const row = rows?.[index];
    const place = row?.suggestion;
    if (!rows || !row || !place) return;
    const next = [...rows];
    next[index] = {
      ...row, verified: true, suggestion: undefined,
      venue: { ...row.venue, name: place.name, address: place.address, type: place.type ?? row.venue.type, lat: place.lat, lon: place.lon, venueToken: place.venueToken },
    };
    setRows(next);
    setTicked(current => new Set(current).add(index));
    keepDraft({ rows: next });
  };

  /** The user fixed a venue in the list (picked it on Google Maps, or typed it). It is ticked, ready to save. */
  const editRow = (index: number, row: VenueRow) => {
    if (!rows) return;
    // A venue found through "Search by name" joins the list where the user searched, at the bottom (founder, 3 Dec 2026).
    if (!rows[index]?.venue.address.trim() && row.venue.address.trim()) {
      setSearchedRows(current => current.includes(index) ? current : [...current, index]);
    }
    const next = rows.map((current, i) => i === index ? row : current);
    signals.current.edited = true;
    setRows(next);
    setTicked(current => new Set(current).add(index));
    setEditingRow(undefined);
    keepDraft({ rows: next });
  };

  /** Save every ticked venue that is not saved yet, one after another. A failure leaves that venue ticked to try again. */
  const saveSelected = async () => {
    if (!rows || saving) return;
    setSaving(true);
    setError('');
    const done: Record<number, SavedVenue> = { ...savedRows };
    let failed = 0;
    for (const index of [...ticked].sort((a, b) => a - b)) {
      if (done[index]) continue;
      try {
        const row = await checkedSave(rows[index].venue, link);
        if (!row) continue;
        done[index] = row;
        void afterSaved(row.id);
      } catch {
        failed++;
      }
    }
    setSavedRows(done);
    savedRef.current = done;
    // The list stays under Notifications: until the rest are saved, or for a day once all are.
    if (rows.every((_, index) => done[index])) doneAt.current ??= Date.now();
    if (Object.keys(done).length) keepDraft();
    if (Object.keys(done).length > Object.keys(savedRows).length) {
      onSaved?.();
      const first = Object.values(done)[0];
      logResult('multiple', { name: first?.name, address: first?.address, count: Object.keys(done).length, savedId: first?.id });
    }
    if (failed) fail(failed === 1 ? 'One venue could not be saved. Try again.' : `${failed} venues could not be saved. Try again.`, 'SAVE-FAILED');
    setSaving(false);
  };

  /**
   * "Save selected": two or more places from the user's own search, saved together (a post naming two branches, 3 Dec 2026).
   * Each is a Google place, so it is saved linked to the shared venue. The screen then shows them as a saved list.
   */
  const savePicked = (places: (ExtractedVenueItem | undefined)[] = pickedPlaces.map(index => googlePlaces[index])) => savePlaces(places);
  const savePlaces = async (places: (ExtractedVenueItem | undefined)[]) => {
    const picked = places.filter((place): place is ExtractedVenueItem => !!place);
    if (picked.length < 2 || saving) return;
    setSaving(true);
    setError('');
    const list: VenueRow[] = picked.map(place => ({ verified: true, venue: {
      name: place.name, address: place.address, type: place.type, link, lat: place.lat, lon: place.lon,
      tags: readTags(place.name, true), venueToken: place.venueToken,
    } }));
    const done: Record<number, SavedVenue> = {};
    let failed = 0;
    for (const [index, row] of list.entries()) {
      try {
        const savedRow = await checkedSave(row.venue, link);
        if (!savedRow) continue;
        done[index] = savedRow;
        void afterSaved(savedRow.id);
      } catch {
        failed++;
      }
    }
    setRows(list);
    setSearchedRows([]);
    setTicked(new Set(list.flatMap((_, index) => done[index] ? [] : [index])));
    setSavedRows(done);
    savedRef.current = done;
    setPickedPlaces([]);
    setEditing(false);
    setManual(false);
    setKnown(false);
    setIssue(undefined);
    setOfferShots(false);
    const saved = Object.values(done);
    if (saved.length) {
      if (saved.length === list.length) doneAt.current ??= Date.now();
      // The places picked replace what was found, so the list opens again as it looks now.
      shownResult.current = { rows: list, candidates: [] };
      keepDraft();
      onSaved?.();
      logResult('multiple', { name: saved[0].name, address: saved[0].address, count: saved.length, savedId: saved[0].id });
    }
    if (failed) fail(failed === 1 ? 'One venue could not be saved. Try again.' : `${failed} venues could not be saved. Try again.`, 'SAVE-FAILED');
    setSaving(false);
  };

  const startSharing = (index?: number) => {
    setSharingRow(index);
    setSharing(true);
    setError('');
  };

  /**
   * "None of these match": start the details form clean. The closest Google results were just rejected, so none of them
   * (and nothing guessed from the creator's handle) is left in the boxes. The only suggestions are the ones from the user's own search.
   */
  const noneMatch = () => {
    signals.current.none = true;
    setManual(true);
    setError('');
    setName('');
    setAddress('');
    setPosition(undefined);
    setPlaceQuery(issue?.areaOnly?.search ?? '');
    setCandidates([]);
    setChoices([]);
    setChosen([]);
  };

  /** Google found places that might be the venue: let the user pick instead of showing an error. */
  const choosing = !busy && !sharing && !manual && !venue && !saved && choices.length > 0 &&
    (issue?.reason === 'ambiguous' || issue?.reason === 'no_match');
  /** Only Google places are offered to pick from. What the AI read is shown in the fields, never as a choice. */
  const googlePlaces = candidates.filter(candidate => candidate.lat != null && candidate.lon != null);
  /**
   * A venue with no address still gets its own card when Google offered a close match ("Is this it?"): hiding it threw
   * away a food truck Google had found (4 Dec 2026). Without a match it is left to "Search by name".
   */
  const hasCard = (row: VenueRow, index: number) => !!savedRows[index] || !!row.venue.address.trim() || (!row.verified && !!row.suggestion);
  /** The first venue in the list with no card, offered through "Search by name" instead. */
  const unsureIndex = rows?.findIndex((row, index) => !hasCard(row, index)) ?? -1;
  const unsureRow = unsureIndex >= 0 ? unsureIndex : undefined;
  /** Once anything in the list is saved, "Search by name" is no longer offered (founder, 3 Dec 2026). */
  const anySaved = Object.keys(savedRows).length > 0;
  /** The venue Quick Share sends: one of the list, or the only one. */
  const shareVenue = sharingRow !== undefined ? rows?.[sharingRow]?.venue : venue;
  /** Ticked and not saved yet. */
  // A Google Maps link is the place the user chose, street or not.
  const singleWarning = venue && (isGoogleMapsLink(link) ? undefined : venueWarning(venue, venue.mentioned));
  const toSave = [...ticked].filter(index => !savedRows[index]).length;
  /** The venue being searched for by name, shown in place of the "unsure" line, under the cards. */
  const searchingRow = editingRow !== undefined && rows?.[editingRow] && !hasCard(rows[editingRow], editingRow) ? editingRow : undefined;
  /** Cards in the order found by AI Save, then the ones found through "Search by name", where the user searched. */
  const rowOrder = rows ? [...rows.keys()].filter(index => !searchedRows.includes(index)).concat(searchedRows.filter(index => index < rows.length)) : [];
  /** Venues shown as cards: those with an address or a Google match to confirm, and any already saved. */
  const listedRows = rows?.filter(hasCard).length ?? 0;
  /** Something here is still unsaved, so say where it waits. */
  const allSaved = !busy && !sharing && !!rows?.length && rows.every((_, index) => savedRows[index]);
  const unfinished = !busy && !sharing && !saved && (!rows || rows.some((_, index) => !savedRows[index]));
  const validDetails = Boolean(name.trim() && address.trim());
  const detailsMatchSaved = !!saved && saved.name === venue?.name && saved.address === venue?.address;
  const correctionSaved = !!saved && saved.name === name.trim() && saved.address === address.trim();

  /**
   * Reels and photo posts often show the venue only in the picture: screenshots are offered when no venue was found
   * (only Google's closest guesses, or details still to fill in). A found venue or list does not show the option.
   */
  const { platform: site, postKind } = describeLink(link);
  const postWord = postKind === 'video' ? 'video' : postKind === 'photo' || postKind === 'post' ? 'photos' : 'video or photos';
  const shotsHint = SCREENSHOT_SITES.has(site) && !busy && !sharing && !offerShots && !saved && !venue && !rows
    && Object.keys(savedRows).length === 0;

  if (hidden) return <p role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 rounded-lg border border-border bg-popover p-3 text-center text-sm shadow-2">
    AI Save is still searching. It will open here when it's ready.
  </p>;

  if (shots) return <ScreenshotSaveDialog count={shots.count} loadImages={async () => shots.images} onClose={onClose} link={link}
    onWorking={onWorking} onBackground={onBackground} onReady={onReady} closeRequest={closeRequest} onPlan={onPlan} onOpenPlan={onOpenPlan} initialCollections={collectionIds}
    onSaved={() => { usedShots.current = true; sendResult(); onSaved?.(); }} />;

  return <Dialog open onOpenChange={open => { if (!open) void close(); }}>
    <DialogContent className="isolate focus-visible:outline-none focus-visible:ring-0"
      onOpenAutoFocus={event => { event.preventDefault(); (event.target as HTMLElement).focus(); }}>
      <div>
        {compact && <img className="mb-4 size-8 rounded-lg" src={fallbackImage} alt="The Unsaved" />}
        <div className="pr-10">
        <DialogTitle>{sharing ? 'Quick Share' : rows ? 'Venues from this link' : choosing && issue?.areaOnly ? 'Where the walk starts' : choosing ? 'Confirm the venue' : compact ? 'AI Save or Create plan' : 'Venue from link'}</DialogTitle>
        <DialogDescription aria-live="polite">{busy ? 'This usually takes 10 to 30 seconds.'
          : sharing ? 'Recommend this venue to a friend.'
          : rows ? (listedRows ? `We found ${listedRows} ${listedRows === 1 ? 'venue' : 'venues'}. Tick the ones to save.` : "We're unsure of the venues in this post.")
          : choosing && issue?.areaOnly ? `This post doesn't name the place, only the area (${issue.areaOnly.area}). It says where the walk starts, so you can save that instead.`
          : choosing ? (issue?.weak ? "We couldn't find an exact match. These are the closest Google results."
            : 'We found a few possible matches on Google Maps. Choose the correct one to save.')
          : editing ? 'Check the venue details.' : 'Choose what to do with this venue.'}</DialogDescription>
        </div>
      </div>
      {busy && <TalkingQuokka key={attempt} />}
      <input ref={shotInput} type="file" accept="image/*" multiple hidden data-testid="screenshot-input" onChange={event => pickShots(event.target)} />
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {unfinished && <p className="text-sm text-muted-foreground">Not finished? You can close this. It waits under Notifications.</p>}
      {allSaved && <p className="text-sm text-muted-foreground">All saved. This list stays under Notifications for a day.</p>}
      {stoppedAt && !busy && !venue && !rows && !saved && !choosing && <div className="rounded-lg border border-border p-3"><AiSaveSteps steps={stoppedAt} /></div>}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      {error && errorCode === 'SIGNED-OUT' && <Button variant="outline" onClick={() => { void signOut().catch(() => undefined); }}>Sign in again</Button>}
      {busy ? <>
        <AiSaveWaiting steps={steps} note={isOn(md, 'backgroundSave') ? 'You can close this. The venue will be added to the queue and saved in the background.' : 'You can close this. AI Save keeps working, and the result waits under Notifications.'} />
        {isOn(md, 'advancedQuickShare') && <>
          <AdvancedQuickShareButton open={showLayouts} onToggle={() => setShowLayouts(open => !open)} />
          {showLayouts && <LayoutPicker settings={md} value={layoutId} onChange={setLayoutId} />}
        </>}
        {isOn(md, 'planWhileReading') && <PlanWhileReading queued={planQueued} onChange={setPlanQueued} />}
        {pickCollections && <CollectionChooser selected={collectionIds} onChange={setCollectionIds} />}
      </>
      : sharing && shareVenue ? (isOn(md, 'quickShareFormat') || isOn(md, 'advancedQuickShare') || isOn(md, 'editPlanBeforeShare')
        ? <MdQuickSharePanel venue={shareVenue} link={link} message={message} onMessage={setMessage} settings={md} layoutId={layoutId} onLayout={setLayoutId}
          advanced={isOn(md, 'advancedQuickShare')} onPlan={onPlan}
          onEditPlan={isOn(md, 'editPlanBeforeShare') ? () => setPlanFirst(shareVenue) : undefined} onBack={() => { setSharing(false); setError(''); }} />
        : <QuickSharePanel venue={shareVenue} saved={sharingRow !== undefined ? savedRows[sharingRow] : saved} onBack={() => { setSharing(false); setError(''); }}
          onShared={sharingRow === undefined ? undefined : () => { setSharedRows(current => new Set(current).add(sharingRow)); setSharing(false); }} />)
      : rows ? <>
        <div role="group" aria-label="Venues found" className="grid gap-2">
          {rowOrder.map(index => {
            const row = rows[index];
            const done = savedRows[index];
            const on = ticked.has(index) || !!done;
            const hasAddress = !!row.venue.address.trim();
            // The whole card is the tap target: the button's `after` layer covers it, and the card's other actions sit above that layer.
            const warning = venueWarning(row.venue, row.mentioned);
            const suggestion = !done && !row.verified ? row.suggestion : undefined;
            // The overlay stays fast: an unchecked address can be saved as it is. Edit and Create plan are on every venue
            // (founder, 17 Dec 2026); a plan needs an address.
            // Venues with no address are not listed one by one: one line under the list offers to search for them, and the
            // search opens there, under the cards (founder, 3 Dec 2026).
            if (!hasCard(row, index)) return null;
            if (editingRow === index) return <div key={index} className="rounded-lg border border-border bg-card p-3">
              <VenueRowEditor row={row} attemptId={progress.current.attemptId} onDone={next => editRow(index, next)} onCancel={() => setEditingRow(undefined)} />
            </div>;
            return <div key={index} className={cn('relative rounded-lg border p-3', on ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card')}>
              <button type="button" role="checkbox" aria-checked={on} aria-label={`Save ${row.venue.name}`} disabled={!hasAddress || !!done || saving}
                onClick={() => toggleRow(index)}
                className="flex w-full items-center gap-3 text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring disabled:cursor-default">
                <AiSavePhoto venue={row.venue} saved={done} />
                <span className="min-w-0 flex-1">
                  <span className="look-heading block break-words font-semibold">{row.venue.name}</span>
                  <span className="flex items-start gap-1 break-words text-sm">{hasAddress && !row.verified && <UnconfirmedAddressMark />}<span>{hasAddress ? row.venue.address : 'No address found'}</span></span>
                </span>
              </button>
              <AiSaveFeedback venueName={row.venue.name} value={ratings[index]} onRate={value => rate(index, row.venue, value)}>
                {!done && warning ? <WarningNote text={warning} /> : <span className="block text-xs text-muted-foreground">{done ? (sharedRows.has(index) ? 'Saved and shared' : 'Saved to My Venues')
                  : row.verified ? 'Confirmed on Google Maps'
                  : hasAddress ? unverifiedNote(row.venue) : 'This venue cannot be saved without an address.'}</span>}
              </AiSaveFeedback>
              {done && <div className="relative mt-2 grid grid-cols-2 gap-2 [&>button]:px-2">
                <Button variant="ai-outline" size="sm" aria-label={`Quick Share ${row.venue.name}`} onClick={() => startSharing(index)}>Quick Share</Button>
                <MdPlanButton existing={isOn(md, 'planAfterSave')} onViewPlan={onClose} onOpenPlan={onOpenPlan} venue={row.venue} onPlan={onPlan} variant="outline" size="sm" aria-label={`Create plan with ${row.venue.name}`}>Create plan</MdPlanButton>
                <AddToCollection venueId={done.id} size="sm" className="col-span-2" />
              </div>}
              {hasAddress && isOn(md, 'addToPlan') && <MdAddToPlan className="relative mt-3" venue={{ ...row.venue, link }} onNewPlan={() => onPlan(row.venue)} />}
              {suggestion && <div className="relative mt-3 grid gap-1 rounded-md border border-border bg-background p-3">
                <p className="text-xs text-muted-foreground">Is this it? Google's closest match:</p>
                <p className="look-heading break-words text-sm font-semibold">{suggestion.name}</p>
                <p className="break-words text-sm">{suggestion.address}</p>
                <Button variant="outline" size="sm" className="mt-1 w-fit" disabled={saving} onClick={() => acceptSuggestion(index)}
                  aria-label={`Yes, use this: ${suggestion.name}`}>Yes, use this</Button>
              </div>}
              {!done && <div className="relative mt-2 grid grid-cols-2 gap-2 [&>button]:px-2">
                {hasAddress && <MdPlanButton existing={isOn(md, 'planAfterSave')} onViewPlan={onClose} onOpenPlan={onOpenPlan} venue={row.venue} onPlan={onPlan} variant="outline" size="sm" disabled={saving} aria-label={`Create plan with ${row.venue.name}`}>Create plan</MdPlanButton>}
                <Button variant="outline" size="sm" className="text-info" disabled={saving} aria-label={`Edit ${row.venue.name}`}
                  onClick={() => setEditingRow(index)}>Edit</Button>
              </div>}
            </div>;
          })}
        </div>
        {searchingRow !== undefined ? <div className="rounded-lg border border-border bg-card p-3">
          <VenueRowEditor row={rows[searchingRow]} attemptId={progress.current.attemptId} onDone={next => editRow(searchingRow, next)} onCancel={() => setEditingRow(undefined)} />
        </div> : unsureRow !== undefined && !anySaved && <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border p-3">
          <p className="min-w-0 text-small text-muted-foreground">We're unsure of the rest of the venues, try searching by name.</p>
          <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={saving} onClick={() => setEditingRow(unsureRow)}>Search by name</Button>
        </div>}
        {/* Quick Share is on each saved card only (founder, 23 Dec 2026), so with nothing left to save there is no button here. */}
        {(toSave > 0 || !anySaved || saving) && <Button disabled={saving || editingRow !== undefined || !toSave} onClick={() => void saveSelected()}>
          {saving ? 'Saving…' : `Save selected (${toSave})`}
        </Button>}
        {/* One new plan from the venues Google confirmed, and any saved here (founder, 17 Dec 2026). */}
        <CreatePlanButton disabled={saving || editingRow !== undefined} onPlan={onPlan}
          venues={rowOrder.filter(index => rows[index].venue.address.trim() && (rows[index].verified || savedRows[index])).map(index => rows[index].venue)} />
      </> : choosing ? <>
        {choices.length > 1 && <p className="text-small text-muted-foreground">Tap to choose. Pick more than one to save several branches.</p>}
        <div role="group" aria-label="Possible matches" className="grid gap-2">
          {choices.map((candidate, index) => {
            const selected = chosen.includes(index);
            return <button key={index} type="button" role="checkbox" aria-checked={selected}
              onClick={() => setChosen(now => now.includes(index) ? now.filter(i => i !== index) : [...now, index].sort((a, b) => a - b))}
              className={cn('flex w-full items-center rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card')}>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="look-heading break-words font-semibold">{candidate.name}</span>
                <span className="break-words text-sm">{candidate.address}</span>
                <span className="text-sm text-muted-foreground"><TypeTag type={candidate.type} /></span>
              </span>
            </button>;
          })}
        </div>
        <div className="grid gap-2">
          {chosen.length > 1
            ? <Button disabled={saving} onClick={() => void savePlaces(chosen.map(index => choices[index]))}>{saving ? 'Saving…' : `Save selected (${chosen.length})`}</Button>
            : <Button disabled={!chosen.length || saving} onClick={() => void confirmChoice()}>{saving ? 'Saving…' : 'Confirm & Save'}</Button>}
          <Button variant="outline" disabled={saving} onClick={() => noneMatch()}>None of these match</Button>
        </div>
      </> : editing ? <form className="grid gap-3" onSubmit={event => {
        event.preventDefault();
        if (validDetails && !busy && !correctionSaved) void save({
          name: name.trim(), address: address.trim(), type, link, lat: position?.lat ?? null, lon: position?.lon ?? null,
          tags: readTags(name, !!position),
          // Only a Google place picked above and left unedited is linked to the shared venue (editing clears position).
          venueToken: position ? googlePlaces.find(place => place.lat === position.lat && place.lon === position.lon &&
            place.name === name.trim() && place.address === address.trim())?.venueToken : undefined,
        });
      }}>
        {offerShots && !saved && <div className="grid gap-2 rounded-lg border p-3">
          <p role="alert" className="text-body">{offerShots === 'no_caption' ? NO_CAPTION_SHOTS : NOT_FOUND_SHOTS}</p>
          <Button type="button" variant="ai" className="w-fit" disabled={readingShots || saving} onClick={() => shotInput.current?.click()}>
            <ImagePlus aria-hidden="true" />{readingShots ? 'Opening screenshots…' : 'Add screenshots'}
          </Button>
          <p className="text-small text-muted-foreground">{screenshotTip()}</p>
        </div>}
        {googlePlaces.length > 0 && !saved && <fieldset className="grid gap-2 text-sm">
          <legend className="text-label">Places found</legend>
          {googlePlaces.length > 1 && <p className="text-small text-muted-foreground">Tap a place to use it. You can pick more than one.</p>}
          {googlePlaces.map((candidate, index) => {
            const chosen = pickedPlaces.includes(index) || (pickedPlaces.length === 0 && position?.lat === candidate.lat
              && position?.lon === candidate.lon && name === candidate.name && address === candidate.address);
            return <Button key={index} type="button" variant={chosen ? 'secondary' : 'outline'} aria-pressed={chosen}
              className="h-auto justify-start whitespace-normal py-2 text-left" onClick={() => {
                // Several places can be picked to save together (3 Dec 2026). With one picked, it fills the details as before.
                const next = pickedPlaces.includes(index) ? pickedPlaces.filter(i => i !== index) : [...pickedPlaces, index];
                setPickedPlaces(next);
                const only = next.length === 1 ? googlePlaces[next[0]] : undefined;
                if (only) {
                  setName(only.name); setAddress(only.address); setType(only.type);
                  setPosition(only.lat != null && only.lon != null ? { lat: only.lat, lon: only.lon } : undefined);
                } else if (!next.length) {
                  setPosition(undefined);
                }
              }}>
              <span className="grid min-w-0"><span className="look-heading break-words font-semibold">{candidate.name}</span><span className="break-words text-muted-foreground">{candidate.address}</span></span>
            </Button>;
          })}
          {pickedPlaces.length > 1 && <Button type="button" disabled={saving} onClick={() => void savePicked()}>
            {saving ? 'Saving…' : `Save selected (${pickedPlaces.length})`}
          </Button>}
        </fieldset>}
        <div className="grid gap-2 rounded-lg border p-3">
          <label className="grid gap-1 text-sm" htmlFor="ai-save-place-search">Change location: search Google Places</label>
          <div className="flex gap-2">
            <Input id="ai-save-place-search" maxLength={200} value={placeQuery} placeholder="Enter venue name…"
              onChange={event => setPlaceQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void searchPlaces(); } }} />
            <Button type="button" variant="outline" disabled={searching || !placeQuery.trim() || saving} onClick={() => void searchPlaces()}>
              {searching ? 'Searching…' : 'Search'}
            </Button>
          </div>
        </div>
        <label className="grid gap-1 text-sm">Venue name<Input required maxLength={200} value={name} onChange={event => { typed.current = true; setName(event.target.value); setPosition(undefined); }} /></label>
        <label className="grid gap-1 text-sm">Address<Input required maxLength={500} value={address} onChange={event => { typed.current = true; setAddress(event.target.value); setPosition(undefined); }} /></label>
        {position && <p className="text-sm text-muted-foreground">Location chosen from Google Places. Editing the name or address removes it.</p>}
        <div className="flex flex-wrap gap-2">
          {/* Several places picked: "Save selected" above is the one main action. */}
          {pickedPlaces.length < 2 && <Button type="submit" disabled={busy || saving || !validDetails || correctionSaved}>
            {correctionSaved ? 'Saved to My Venues' : saved ? 'Save changes manually' : position ? 'Save this place' : 'Save without verification'}
          </Button>}
          <Button type="button" variant="outline" disabled={busy || saving || !validDetails} onClick={verifyCorrection}>Verify details</Button>
          {issue?.retryable && <Button type="button" variant="outline" disabled={busy || saving} onClick={retryLookup}>
            {issue.stage === 'identify' ? 'Retry identification' : issue.stage === 'verify' ? 'Retry verification' : 'Retry lookup'}
          </Button>}
        </div>
      </form> : venue && <>
        <div className="rounded-lg border p-3">
          <div className="flex items-center gap-3">
            <AiSavePhoto venue={venue} saved={detailsMatchSaved ? saved : undefined} />
            <p className="look-heading min-w-0 flex-1 break-words font-semibold">{venue.name}</p>
            <Button variant="ghost" size="sm" className="text-info" disabled={saving} onClick={() => { signals.current.edited = true; setEditing(true); setError(''); }}>Edit</Button>
          </div>
          <AiSaveFeedback venueName={venue.name} value={ratings[0]} onRate={value => rate(0, venue, value)}>
            <p className="flex items-start gap-1 text-sm">{!isVerified(venue) && <UnconfirmedAddressMark />}<span>{venue.address}</span></p>
            {!isVerified(venue) && <p className="text-xs text-muted-foreground">{unverifiedNote(venue)}</p>}
            {singleWarning && <WarningNote text={singleWarning} />}
          </AiSaveFeedback>
        </div>
        {/* Two by two, all the same size. Before saving there are three: Create plan takes the second row. */}
        <div className="grid grid-cols-2 gap-2 [&>button]:px-2 [&>button]:text-sm">
          <Button disabled={saving || detailsMatchSaved} onClick={() => void save(venue)}>
            {saving ? 'Saving…' : detailsMatchSaved ? <><DrawnTick />Saved</> : 'Save Venue'}
          </Button>
          <Button variant="ai-outline" onClick={() => startSharing()}>Quick Share</Button>
          <MdPlanButton existing={isOn(md, 'planAfterSave')} onViewPlan={onClose} onOpenPlan={onOpenPlan} venue={venue} onPlan={onPlan} variant="outline" className={saved ? undefined : 'col-span-2'}>Create plan</MdPlanButton>
          {saved && <AddToCollection venueId={saved.id} />}
        </div>
        {isOn(md, 'addToPlan') && <MdAddToPlan venue={{ ...venue, link: venue.link ?? link }} onNewPlan={() => onPlan(venue)} />}
      </>}
      {collectionsAlways && unfinished && <CollectionChooser selected={collectionIds} onChange={setCollectionIds} note="The venue goes in here when you save it." />}
      {planFirst && <QuickEventDialog venue={{ type: planFirst.type, link: planFirst.link ?? link }} initialMessage={resolveMessage(message, planFirst)} initialLayoutId={layoutId}
        initial={{ title: `Out with ${planFirst.name}`, date: '', startTime: '', endTime: '', where: planFirst.name, address: planFirst.address }}
        onClose={() => setPlanFirst(undefined)} onOpenPlan={id => { setPlanFirst(undefined); onOpenPlan?.(id); }} />}
      {known && !busy && !sharing && !saved && Object.keys(savedRows).length === 0 && <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border pt-3">
        {/* Kept basic (founder, 3 Dec 2026): a venue we already have reads like any Google-confirmed venue. */}
        <p className="min-w-0 text-small text-muted-foreground">{knownHow.unsure ? 'Please verify with Google.' : 'Confirmed on Google Maps'}</p>
        {knownHow.unsure && venue
          ? <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={saving} onClick={searchByName}>Not here? Search by name</Button>
          : <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={saving} onClick={searchWithAi}>Not right? Search again</Button>}
      </div>}
      {shotsHint && <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border pt-3">
        <p className="min-w-0 text-small text-muted-foreground">Wrong venue, or one missing? If it's only shown in the {postWord}, add screenshots.</p>
        <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={readingShots || saving} onClick={() => shotInput.current?.click()}>
          <ImagePlus aria-hidden="true" />{readingShots ? 'Opening…' : 'Add screenshots'}
        </Button>
      </div>}
    </DialogContent>
    {samePlace.window}
  </Dialog>;
}
