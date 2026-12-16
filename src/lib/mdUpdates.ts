import { type MdFeatureKey, type MdSettings, isOn } from './mdSettings';

/** MD's Settings, tracker 18: what's new, newest first, and the steps to test each one. Add a row here with every new feature. */
export type MdUpdatePage = 'planner' | 'venues' | 'events' | 'settings' | 'home';
export type MdUpdate = { id: string; feature: MdFeatureKey; title: string; page: MdUpdatePage; steps: string[] };

export const MD_UPDATES: readonly MdUpdate[] = [
  { id: '19-stop-dates', feature: 'stopDates', title: 'Dates and optional times for stops', page: 'planner', steps: [
    'Start a plan, tap Saved venues and add two stops.',
    'In Your itinerary, change the date of the second stop. Leave its time blank, or tick No set time.',
    'Tap Create plan. The event page groups the stops by day.',
    'Tap the pencil on a stop to change its date or time.'] },
  { id: '20-multi-filter', feature: 'multiFilter', title: 'Filter by several things at once', page: 'venues', steps: [
    'Tap the filter button beside the search box.',
    'Pick two types, or a type and a collection.',
    'Switch between Any (or) and All (and), and watch the number on the button change.'] },
  { id: '21-checklist', feature: 'eventChecklist', title: 'Event checklist', page: 'events', steps: [
    'Open one of your events and tap Add a checklist.',
    'Add a few items. Tap an item to edit it, or drag its handle to move it.',
    "To show the list on the page instead of a pop-up, change it in MD's Settings."] },
  { id: '22-distances', feature: 'placeDistances', title: 'Distances when adding places', page: 'planner', steps: [
    'Start a plan and tap Saved venues.',
    'Enter a suburb, or tap the location button. Each saved place shows how far away it is.',
    'Add a stop, then switch to Previous stop to measure from there.'] },
  { id: '23-settings-search', feature: 'settingsSearch', title: 'Search settings', page: 'settings', steps: [
    'Tap Search settings at the top of the page.',
    'Type a word, such as password or checklist.',
    'Tap a result to go straight to it.'] },
  { id: '13-collections', feature: 'collectionEverywhere', title: 'Collections on every save', page: 'venues', steps: [
    'Save a venue from a link, screenshots or by typing it in.',
    'Pick or create a collection before it is saved.'] },
  { id: '14-now-first', feature: 'currentEvents', title: 'Happening now first', page: 'events', steps: [
    'An event that is on now shows at the top.',
    'It moves to past events only once it has ended.'] },
  { id: '15-menu', feature: 'customNav', title: 'Choose the bottom menu', page: 'settings', steps: [
    "Open Advanced settings, Developer options, MD's Settings.",
    'Under Menu, tick pages, reorder them and give them names.'] },
];

export const unseenUpdates = (settings: MdSettings): MdUpdate[] =>
  isOn(settings, 'updateNotices') ? MD_UPDATES.filter(update => !settings.seenUpdates.includes(update.id)) : [];

export const seen = (settings: MdSettings, ids: string[]): MdSettings => ({ ...settings, seenUpdates: [...new Set([...settings.seenUpdates, ...ids])] });
