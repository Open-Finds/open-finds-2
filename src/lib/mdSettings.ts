import { useCallback, useEffect, useState } from 'react';
import { cleanChecklist, type ChecklistItem } from './eventChecklist';
import { supabase } from './supabase';
import { resolveMessage } from './shareMessage';

/**
 * MD's Settings (michael-apk only): Michael's requested features, each behind its own toggle under
 * Settings → Advanced settings → Developer options → MD's Settings. Everything is off by default, for new accounts
 * and before anyone signs in, so the base app is unchanged until a feature is switched on.
 *
 * Saved per account in the `md_settings` table (supabase/staging-only/md_settings.sql, also on live since 11 Dec 2026) and cached on the phone,
 * so the share screen can read them at once and an app update never switches anything back off.
 */
export type MdFeatureKey =
  | 'keepSignedOutShares'
  | 'backgroundSave'
  | 'planWhileReading'
  | 'collectionWhileReading'
  | 'quickShareFormat'
  | 'advancedQuickShare'
  | 'customQuickButton'
  | 'fastHome'
  | 'pasteText'
  | 'quickEvent'
  | 'collectionEverywhere'
  | 'currentEvents'
  | 'customNav'
  | 'sideMenu'
  | 'addToPlan'
  | 'editPlanBeforeShare'
  | 'updateNotices'
  | 'multiFilter'
  | 'eventChecklist'
  | 'placeDistances'
  | 'settingsSearch'
  | 'planAfterSave'
  | 'planPrivacy'
  | 'ownStopTime'
  | 'offlinePlans'
  | 'multiActions'
  | 'venueLayouts'
  | 'backWhereIWas'
  | 'noInviteMessage'
  | 'planLayouts'
  | 'calendarItems'
  | 'keepStopTimes'
  | 'stopDate'
  | 'updatePopup'
  | 'savedMessages'
  | 'calendarFormat'
  | 'stopEnds'
  | 'stopDistances'
  | 'navMotion'
  | 'homeLayout';

export type MdFeature = { key: MdFeatureKey; category: string; label: string; description: string; tracker: string };

/** Listed in this order, grouped by category. `tracker` is the row on Michael's project tracker. */
export const MD_FEATURES: readonly MdFeature[] = [
  { key: 'keepSignedOutShares', category: 'Share to app', tracker: '2', label: 'Keep shares when signed out',
    description: "A post shared before you're signed in is kept on this phone, then added to your account under Notifications once you sign in." },
  { key: 'backgroundSave', category: 'Share to app', tracker: '3', label: 'Save in the background',
    description: 'Swipe down or tap X while the venue is being found to keep scrolling. A confirmed venue is saved for you and you get a notification.' },
  { key: 'planWhileReading', category: 'Share to app', tracker: '5', label: 'Create a plan while reading',
    description: 'Adds a Create plan button while the venue is being found. The planner opens with the venue as soon as it is found.' },
  { key: 'collectionWhileReading', category: 'Share to app', tracker: '6', label: 'Pick a collection while reading',
    description: 'Choose collections while the venue is being found. The venue is saved into them once it is found, even if you closed the pop-up.' },
  { key: 'quickShareFormat', category: 'Quick Share', tracker: '4', label: "Michael's Quick Share format",
    description: 'Quick Share sends one message: your message, the venue name and address, the original post link and "Quick Shared using The Unsaved".' },
  { key: 'advancedQuickShare', category: 'Quick Share', tracker: '4', label: 'Advanced Quick Share layouts',
    description: 'An Advanced Quick Share button (or swipe up) in the share pop-up to pick one of your saved layouts, plus Create plan and Share.' },
  { key: 'customQuickButton', category: 'Middle button', tracker: '8', label: 'Choose what the middle button does',
    description: 'Tick what the big middle button opens below. One ticked opens it straight away; several show a menu.' },
  { key: 'fastHome', category: 'Home', tracker: '9', label: 'Load Home instantly',
    description: "Now built into the main app for everyone (8 Dec): Home shows the phone's copy at once, then refreshes. This switch no longer changes anything." },
  { key: 'pasteText', category: 'Save and plan', tracker: '10, 11', label: 'Paste text to save or plan',
    description: "Paste a message with the details. AI reads the venue, date and time, shows its best guess even when Google can't confirm it, then save the venue or create a plan." },
  { key: 'quickEvent', category: 'Save and plan', tracker: '12', label: 'Quick event (no venue)',
    description: 'Create an event with just a name, date, time and place, no saved venue. Quick Share it with your layouts, add it to your calendar, and friends can open the link and add it to theirs.' },
  { key: 'collectionEverywhere', category: 'Save and plan', tracker: '13', label: 'Collections on every save',
    description: 'Pick or create collections whenever you save a venue: from a link, screenshots, pasted text or typed in, even while it is still being found. Quick Find asks right after saving.' },
  { key: 'addToPlan', category: 'Save and plan', tracker: '16', label: 'Add to an existing plan',
    description: 'A new place shared to the app can go into a plan you already have, or a new one.' },
  { key: 'editPlanBeforeShare', category: 'Quick Share', tracker: '17', label: 'Edit the plan before sharing',
    description: "Create plan and Share opens the plan's name, date, time and place first. Nothing is sent until you've checked them." },
  { key: 'currentEvents', category: 'Events', tracker: '14', label: 'Happening now first',
    description: 'Events on right now show at the top, and only move to past events once they have ended. With no finish time, an event counts as ended at the end of its day.' },
  { key: 'eventChecklist', category: 'Events', tracker: '21', label: 'Event checklist',
    description: 'An Add a checklist button on your events. Nothing else shows until you add one. Tick, edit and reorder the items.' },
  { key: 'placeDistances', category: 'Save and plan', tracker: '22', label: 'Distances when adding places',
    description: 'Enter an address, suburb or postcode, or use your location, to see how far each saved place is while you plan. Can measure from the stop before instead.' },
  { key: 'multiFilter', category: 'Saved venues', tracker: '20', label: 'Filter by several things at once',
    description: 'Pick several types, collections and dietary needs, then show places that match any of them or all of them.' },
  { key: 'settingsSearch', category: 'Settings', tracker: '23', label: 'Search settings',
    description: "A search button on the Settings page. It finds MD's Settings too." },
  { key: 'updateNotices', category: 'Settings', tracker: '18', label: 'Show new updates in Notifications',
    description: "Each new MD feature shows under Notifications. Tap one to turn it on and follow the steps to test it." },
  { key: 'planAfterSave', category: 'Save and plan', tracker: '24, 25', label: 'Plan it after every save',
    description: 'However a place is saved (a link, screenshots, pasted text, Quick Find or typed in), you can start a new plan with it or add it to one you already have.' },
  { key: 'ownStopTime', category: 'Events', tracker: '27', label: 'Time for your own places',
    description: "When you add your own place as a stop, set its time there and then. It goes on the day that's open." },
  { key: 'planPrivacy', category: 'Events', tracker: '26', label: 'Choose how new plans start',
    description: 'Pick whether new plans start public, private or ask you every time. Hosts can show a private plan\'s password, and get a few ideas for one.' },
  { key: 'offlinePlans', category: 'Events', tracker: '29', label: 'Open plans with no internet',
    description: "A plan you've opened before opens from this phone with no internet, with a note that it couldn't refresh. It's cleared when you sign out." },
  { key: 'multiActions', category: 'Saved venues', tracker: '30', label: 'More for several venues',
    description: 'After tapping Select on Saved venues: Quick Share them in one message, add them to a collection, change their type, add a tag, or delete them.' },
  { key: 'venueLayouts', category: 'Quick Share', tracker: '31', label: 'Your layouts when sharing a venue',
    description: "Share on a venue's page lets you send the usual link, or one of your Quick Share layouts. Use {page} in a layout for the venue's link in the app." },
  { key: 'noInviteMessage', category: 'Events', tracker: '33', label: 'No invite message when sharing a plan',
    description: 'Share link on a plan sends just the link, without the "you in? RSVP here" message the app adds.' },
  { key: 'planLayouts', category: 'Quick Share', tracker: '34', label: 'Your layouts when sharing a plan',
    description: "Share on a plan lets you send the usual invite, or your own message in one of your Quick Share layouts. Use {stops} in a layout for the list of stops." },
  { key: 'calendarItems', category: 'Events', tracker: '35', label: 'Calendar: the plan and each stop',
    description: 'Add to Calendar puts in the whole plan and each stop as its own item, or just one of them. The calendar file opens on Android too.' },
  { key: 'keepStopTimes', category: 'Events', tracker: '36', label: "Keep stop times when the plan's time changes",
    description: "Changing a plan's start time, or making it all day, leaves the stop times as they are." },
  { key: 'stopDate', category: 'Events', tracker: '37', label: 'Pick a date for a stop',
    description: "The pencil on a stop lets you pick its date as well as its time. A date outside the plan makes the plan longer so it fits." },
  { key: 'updatePopup', category: 'Settings', tracker: '38', label: 'New settings pop-up',
    description: "When an update brings new MD features, a pop-up shows them the first time you open the app, to turn them on there." },
  { key: 'savedMessages', category: 'Quick Share', tracker: '34', label: 'Saved messages when sharing a plan',
    description: "Sharing a plan shows its link with an empty message box above and your saved messages below. Save a message with one tap, delete it, or manage them here. Private plans always include the password." },
  { key: 'calendarFormat', category: 'Events', tracker: '35', label: 'Your calendar format',
    description: 'Choose what Add to Calendar puts in the name and notes of the plan and of each stop.' },
  { key: 'stopEnds', category: 'Events', tracker: '36', label: 'Finish date and time for stops',
    description: "The pencil on a stop lets you set when you leave it. It doesn't have to be when the next stop starts." },
  { key: 'stopDistances', category: 'Events', tracker: '36', label: 'Distances between stops',
    description: 'Tap Show distances on a plan to see how far each stop is from the one before, or tap a distance to measure from where you are.' },
  { key: 'homeLayout', category: 'Home', tracker: '40', label: 'Choose your Home page',
    description: 'Pick what Home shows and in what order, including tiles for your upcoming plans.' },
  { key: 'navMotion', category: 'Menu', tracker: '39', label: 'How the bottom menu moves',
    description: 'Keep it spinning, keep the middle button the same while the rest spin, or keep every button still.' },
  { key: 'backWhereIWas', category: 'Menu', tracker: '32', label: 'Back to where I was',
    description: 'Closing a plan, with its back arrow or the phone\'s Back button, returns to the page you opened it from, at the same spot.' },
  { key: 'customNav', category: 'Menu', tracker: '15', label: 'Choose the bottom menu',
    description: 'Tick the pages to show in the phone menu, put them in your own order and give them your own names.' },
  { key: 'sideMenu', category: 'Menu', tracker: '15', label: 'Side menu',
    description: 'A menu button at the top left opens a side menu with the pages you tick.' },
];

/** The pages either menu can show (tracker 15), in the phone menu's usual order. */
export const NAV_PAGES = [
  { id: 'friends', label: 'Discover' },
  { id: 'planner', label: 'Create plans' },
  { id: 'events', label: 'Calendar' },
  { id: 'home', label: 'Home' },
  { id: 'quickfind', label: 'Quick Find' },
  { id: 'venues', label: 'Saved' },
  { id: 'settings', label: 'Settings' },
] as const;
export type NavPage = (typeof NAV_PAGES)[number]['id'];
/** One page: your name for it (blank keeps the usual one), and which menus show it. The list's order is the menus' order. */
export type NavItem = { id: NavPage; label: string; bottom: boolean; side: boolean };
export const NAV_NAME_MAX = 14;
export const DEFAULT_NAV: NavItem[] = NAV_PAGES.map(({ id }) => ({ id, label: '', bottom: true, side: true }));

/** Every page exactly once, whatever was stored: unknown ones are dropped and missing ones join at the end. */
function cleanNav(value: unknown): NavItem[] {
  const items: NavItem[] = [];
  for (const raw of Array.isArray(value) ? value as Partial<NavItem>[] : []) {
    const page = NAV_PAGES.find(({ id }) => id === raw?.id);
    if (!page || items.some(item => item.id === page.id)) continue;
    items.push({ id: page.id, label: typeof raw.label === 'string' ? raw.label.slice(0, NAV_NAME_MAX) : '', bottom: raw.bottom !== false, side: raw.side !== false });
  }
  return [...items, ...DEFAULT_NAV.filter(({ id }) => !items.some(item => item.id === id))];
}

/** The pages for one menu, named. Undefined when its toggle is off, or nothing is ticked: the usual menu stays. */
export function menuPages(settings: MdSettings, menu: 'bottom' | 'side'): { id: NavPage; label?: string }[] | undefined {
  if (!isOn(settings, menu === 'bottom' ? 'customNav' : 'sideMenu')) return undefined;
  const pages = settings.nav.filter(item => item[menu]).map(({ id, label }) => ({ id, label: label.trim() || undefined }));
  return pages.length ? pages : undefined;
}

/** What the middle button can open (tracker 8). */
export type QuickAction = 'quickFind' | 'saveLink' | 'uploadImage' | 'takePhoto' | 'pasteText' | 'createPlan' | 'quickEvent';
export const QUICK_ACTIONS: readonly { id: QuickAction; label: string }[] = [
  { id: 'quickFind', label: 'Quick Find' },
  { id: 'saveLink', label: 'Save a venue or place' },
  { id: 'uploadImage', label: 'Upload image with details' },
  { id: 'takePhoto', label: 'Take a photo with details' },
  { id: 'pasteText', label: 'Paste text with details' },
  { id: 'createPlan', label: 'Create new plan' },
  { id: 'quickEvent', label: 'Quick event (no venue)' },
];

/** What the middle button opens. Quick Find unless the toggle is on and something is ticked. */
export function quickActions(settings: MdSettings): QuickAction[] {
  if (!isOn(settings, 'customQuickButton') || !settings.quickButton.length) return ['quickFind'];
  return QUICK_ACTIONS.map(action => action.id).filter(id => settings.quickButton.includes(id));
}

export type QuickShareLayout = { id: string; name: string; template: string };

/** The tokens a layout can use. {message} is what you type; the rest are filled once the venue is found. */
export const LAYOUT_TOKENS = ['{message}', '{name}', '{address}', '{link}', '{date}', '{time}', '{page}', '{stops}'] as const;

/** Always first, and cannot be changed or removed. */
export const DEFAULT_LAYOUT: QuickShareLayout = {
  id: 'default',
  name: 'Default',
  template: '{message}\n\n• {name}\n• {address}\n\n{link}\n\nQuick Shared using The Unsaved',
};

export type MdSettings = {
  features: Partial<Record<MdFeatureKey, boolean>>;
  /** Your own layouts. The default layout is not stored: it is always added first. */
  layouts: QuickShareLayout[];
  /** Tracker 8: what the middle button opens, when 'customQuickButton' is on. */
  quickButton: QuickAction[];
  /** Tracker 15: the menus' pages, order and names. */
  nav: NavItem[];
  /** Tracker 1: the master switch is off. Every other setting is kept for when it is turned back on. */
  paused: boolean;
  /** Tracker 21: where an event's checklist opens. */
  checklistView: 'popup' | 'page';
  /** Tracker 18: updates already opened or cleared. */
  seenUpdates: string[];
  /** Tracker 26: how a new plan starts. */
  planPrivacy: PlanPrivacy;
  /** Tracker 38: updates the new-settings pop-up was told not to show again. */
  popupSeen: string[];
  /** Tracker 34: saved messages for sharing a plan, in your order. */
  messages: string[];
  /** Tracker 35: the calendar items' names and notes. */
  calendar: CalendarFormat;
  /** Tracker 36: kilometres and metres, or miles and feet. */
  units: DistanceUnit;
  /** Tracker 39. */
  navMotion: NavMotion;
  /** Tracker 40: Home's sections, in order. */
  home: HomeItem[];
  /** Tracker 41: saved checklists to start a new one from. */
  checklistTemplates: ChecklistTemplate[];
  /** Tracker 41: whether new checklist items are shared with guests. */
  checklistNewShared: boolean;
};

/** Tracker 41: a saved checklist. */
export type ChecklistTemplate = { id: string; name: string; items: ChecklistItem[] };
export const TEMPLATES_MAX = 20;

function cleanTemplates(value: unknown): ChecklistTemplate[] {
  return (Array.isArray(value) ? value : []).filter((t): t is ChecklistTemplate => !!t && typeof t.id === 'string' && typeof t.name === 'string')
    .slice(0, TEMPLATES_MAX).map(t => ({ id: t.id.slice(0, 64), name: t.name.trim().slice(0, 40) || 'Checklist',
      items: (cleanChecklist(t.items) ?? []).map(item => ({ ...item, done: false })) }));
}

export type PlanPrivacy = 'public' | 'private' | 'ask';

/** Tracker 39: the bottom menu spins, spins around a middle button that stays, or stays still. */
export type NavMotion = 'moving' | 'middle' | 'static';
/** Tracker 36: how distances are written. */
export type DistanceUnit = 'metric' | 'imperial';
/** Tracker 40: what Home can show. */
export const HOME_SECTIONS = [
  { id: 'next', label: 'Next plan' },
  { id: 'upcoming', label: 'Upcoming plans (tiles)' },
  { id: 'stats', label: 'Saved and upcoming counts' },
  { id: 'progress', label: 'Turned real' },
  { id: 'ready', label: 'Ready when you are (saved places)' },
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number]['id'];
export type HomeItem = { id: HomeSection; show: boolean };
export const DEFAULT_HOME: HomeItem[] = [
  { id: 'next', show: true }, { id: 'upcoming', show: false }, { id: 'stats', show: true }, { id: 'progress', show: true }, { id: 'ready', show: true },
];
/** Tracker 35: what goes in each calendar item. Tokens are filled from the plan or the stop. */
export type CalendarFormat = { planTitle: string; planNotes: string; stopTitle: string; stopNotes: string };
export const CALENDAR_TOKENS = ['{name}', '{info}', '{stops}', '{link}', '{place}', '{stop}', '{address}'] as const;
export const DEFAULT_CALENDAR: CalendarFormat = {
  planTitle: '{name}',
  // {stops} is left out when the stops go in as their own items.
  planNotes: '{info}\n\n{stops}\n\n{link}',
  stopTitle: '{stop}',
  stopNotes: 'Part of {name}\n{link}',
};
export const MESSAGES_MAX = 50;
export const MESSAGE_MAX = 500;

export const EMPTY_SETTINGS: MdSettings = { features: {}, layouts: [], quickButton: [], nav: DEFAULT_NAV, paused: false, checklistView: 'popup', seenUpdates: [], planPrivacy: 'public', popupSeen: [],
  messages: [], calendar: DEFAULT_CALENDAR, units: 'metric', navMotion: 'moving', home: DEFAULT_HOME, checklistTemplates: [], checklistNewShared: true };

const CACHE = 'unsaved:md-settings:';
/** The last signed-in account's settings on this phone: what the share screen uses before anyone has signed in. */
const LAST = CACHE + 'last-account';
const CHANGED = 'md-settings';
const MAX_LAYOUTS = 20;

/** Keeps only what we know, so a damaged or hand-edited export can never break the app. */
export function cleanSettings(value: unknown): MdSettings {
  const input = (value && typeof value === 'object' ? value : {}) as Partial<MdSettings>;
  const features: MdSettings['features'] = {};
  const given = (input.features && typeof input.features === 'object' ? input.features : {}) as Record<string, unknown>;
  for (const { key } of MD_FEATURES) if (given[key] === true) features[key] = true;
  const layouts = (Array.isArray(input.layouts) ? input.layouts : [])
    .filter((item): item is QuickShareLayout => !!item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.template === 'string')
    .filter(item => item.id !== DEFAULT_LAYOUT.id)
    .slice(0, MAX_LAYOUTS)
    .map(item => ({ id: item.id.slice(0, 64), name: item.name.trim().slice(0, 40) || 'Layout', template: item.template.slice(0, 1000) }));
  const ids = QUICK_ACTIONS.map(action => action.id) as string[];
  const quickButton = (Array.isArray(input.quickButton) ? input.quickButton : []).filter((id): id is QuickAction => ids.includes(id as string));
  return { features, layouts, quickButton: [...new Set(quickButton)], nav: cleanNav(input.nav), paused: input.paused === true,
    checklistView: input.checklistView === 'page' ? 'page' : 'popup',
    planPrivacy: input.planPrivacy === 'private' || input.planPrivacy === 'ask' ? input.planPrivacy : 'public',
    seenUpdates: idList(input.seenUpdates), popupSeen: idList(input.popupSeen),
    messages: [...new Set((Array.isArray(input.messages) ? input.messages : []).filter((m): m is string => typeof m === 'string')
      .map(m => m.trim().slice(0, MESSAGE_MAX)).filter(Boolean))].slice(0, MESSAGES_MAX),
    calendar: cleanCalendar(input.calendar),
    units: input.units === 'imperial' ? 'imperial' : 'metric',
    navMotion: input.navMotion === 'middle' || input.navMotion === 'static' ? input.navMotion : 'moving',
    home: cleanHome(input.home),
    checklistTemplates: cleanTemplates(input.checklistTemplates), checklistNewShared: input.checklistNewShared !== false };
}

function cleanCalendar(value: unknown): CalendarFormat {
  const given = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof CalendarFormat, unknown>>;
  const pick = (key: keyof CalendarFormat) => typeof given[key] === 'string' ? (given[key] as string).slice(0, 1000) : DEFAULT_CALENDAR[key];
  return { planTitle: pick('planTitle'), planNotes: pick('planNotes'), stopTitle: pick('stopTitle'), stopNotes: pick('stopNotes') };
}

/** Every section once, in the stored order; new ones join at the end, hidden. */
function cleanHome(value: unknown): HomeItem[] {
  const items: HomeItem[] = [];
  for (const raw of Array.isArray(value) ? value as Partial<HomeItem>[] : []) {
    const known = HOME_SECTIONS.find(({ id }) => id === raw?.id);
    if (known && !items.some(item => item.id === known.id)) items.push({ id: known.id, show: raw.show === true });
  }
  return items.length ? [...items, ...DEFAULT_HOME.filter(({ id }) => !items.some(item => item.id === id)).map(item => ({ ...item, show: false }))] : DEFAULT_HOME;
}

/** Tracker 35: a calendar format filled in. Lines whose tokens are all empty are dropped, as in Quick Share layouts. */
export function fillFormat(template: string, values: Partial<Record<(typeof CALENDAR_TOKENS)[number], string>>): string {
  return template.split('\n').map(line => {
    const tokens = CALENDAR_TOKENS.filter(token => line.includes(token));
    if (tokens.length && tokens.every(token => !values[token]?.trim())) return null;
    return tokens.reduce((text, token) => text.split(token).join((values[token] ?? '').trim()), line).trimEnd();
  }).filter((line): line is string => line !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** A list of update ids, as stored: no repeats, at most 200. */
function idList(value: unknown): string[] {
  return [...new Set((Array.isArray(value) ? value : []).filter((id): id is string => typeof id === 'string'))].slice(-200).map(id => id.slice(0, 64));
}

/** Every layout in order: the default first, then your own. */
export const allLayouts = (settings: MdSettings): QuickShareLayout[] => [DEFAULT_LAYOUT, ...settings.layouts];

export function readCached(owner?: string): MdSettings {
  try {
    const raw = localStorage.getItem(owner ? CACHE + owner : LAST);
    return raw ? cleanSettings(JSON.parse(raw)) : EMPTY_SETTINGS;
  } catch {
    return EMPTY_SETTINGS;
  }
}

function writeCached(owner: string, settings: MdSettings) {
  try {
    const raw = JSON.stringify(settings);
    localStorage.setItem(CACHE + owner, raw);
    localStorage.setItem(LAST, raw);
    window.dispatchEvent(new Event(CHANGED));
  } catch { /* storage unavailable: the account copy still holds them */ }
}

export async function loadSettings(owner: string): Promise<MdSettings> {
  const { data, error } = await supabase.from('md_settings').select('settings').eq('user_id', owner).maybeSingle();
  if (error) throw error;
  const settings = data ? cleanSettings(data.settings) : EMPTY_SETTINGS;
  writeCached(owner, settings);
  return settings;
}

export async function saveSettings(owner: string, settings: MdSettings): Promise<void> {
  const clean = cleanSettings(settings);
  writeCached(owner, clean);
  const { error } = await supabase.from('md_settings')
    .upsert({ user_id: owner, settings: clean, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}

/**
 * This account's settings: the phone's copy at once, then the account's copy. Signed out, the last account on this phone
 * (used only by the share screen; the Settings menu needs an account).
 */
export function useMdSettings(owner: string | undefined) {
  const [settings, setSettings] = useState<MdSettings>(() => readCached(owner));
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setSettings(readCached(owner));
    if (owner) void loadSettings(owner).then(value => { if (active) setSettings(value); }).catch(() => undefined);
    const refresh = () => { if (active) setSettings(readCached(owner)); };
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      active = false;
      window.removeEventListener(CHANGED, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [owner]);
  const update = useCallback(async (next: MdSettings) => {
    if (!owner) return;
    setSettings(cleanSettings(next));
    setError('');
    try {
      await saveSettings(owner, next);
    } catch {
      setError("Couldn't save to your account. It's kept on this phone; try again when you're online.");
    }
  }, [owner]);
  return { settings, update, error };
}

/** Whether a feature works right now: switched on, and the master switch is not off. */
export const isOn = (settings: MdSettings, key: MdFeatureKey): boolean => !settings.paused && settings.features[key] === true;

/** Export: plain JSON, the same on staging and production, so it can be restored on either. */
export function exportSettings(settings: MdSettings): string {
  return JSON.stringify({ app: 'the-unsaved', kind: 'md-settings', version: 1, exportedAt: new Date().toISOString(), settings: cleanSettings(settings) }, null, 2);
}

export function importSettings(text: string): MdSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That isn't an MD's Settings export.");
  }
  const file = parsed as { kind?: unknown; settings?: unknown };
  if (!file || file.kind !== 'md-settings') throw new Error("That isn't an MD's Settings export.");
  return cleanSettings(file.settings);
}

/**
 * A layout filled in. Tokens with nothing to fill them are dropped with their bullet, and the blank lines left behind are
 * tidied, so an empty message never leaves a gap at the top.
 */
export function renderLayout(template: string, values: { message?: string; name?: string; address?: string; link?: string; date?: string; time?: string; page?: string; stops?: string }): string {
  const venue = { name: values.name, address: values.address };
  const fill: Record<string, string> = {
    '{message}': resolveMessage(values.message ?? '', venue),
    '{name}': (values.name ?? '').trim(),
    '{address}': (values.address ?? '').trim(),
    '{link}': (values.link ?? '').trim(),
    '{date}': (values.date ?? '').trim(),
    '{time}': (values.time ?? '').trim(),
    '{page}': (values.page ?? '').trim(),
    '{stops}': (values.stops ?? '').trim(),
  };
  return template
    .split('\n')
    .map(line => {
      const tokens = LAYOUT_TOKENS.filter(token => line.includes(token));
      if (tokens.length && tokens.every(token => !fill[token])) return null;
      return tokens.reduce((text, token) => text.split(token).join(fill[token]), line).trimEnd();
    })
    .filter((line): line is string => line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ── Shares kept while signed out (tracker 2) ── */

export type PendingShare = { link: string; sharedText?: string; at: number };
const PENDING = 'unsaved:md-pending-shares';

export function readPendingShares(): PendingShare[] {
  try {
    const items = JSON.parse(localStorage.getItem(PENDING) ?? '[]');
    return Array.isArray(items) ? items.filter(item => typeof item?.link === 'string' && typeof item.at === 'number') : [];
  } catch {
    return [];
  }
}

function writePending(items: PendingShare[]) {
  try { localStorage.setItem(PENDING, JSON.stringify(items.slice(0, 20))); } catch { /* storage unavailable */ }
}

export function keepPendingShare(share: PendingShare) {
  writePending([share, ...readPendingShares().filter(item => item.link !== share.link)]);
}

export function dropPendingShare(link: string) {
  const rest = readPendingShares().filter(item => item.link !== link);
  writePending(rest);
}

/** Every kept share, removed from the phone's list (the caller adds them to the account). */
export function takePendingShares(): PendingShare[] {
  const items = readPendingShares();
  if (items.length) writePending([]);
  return items;
}
