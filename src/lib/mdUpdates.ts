import { type MdFeatureKey, type MdSettings, isOn } from './mdSettings';

/** MD's Settings, tracker 18: what's new, newest first, and the steps to test each one. Add a row here with every new feature. */
export type MdUpdatePage = 'planner' | 'venues' | 'events' | 'settings' | 'home';
export type MdUpdate = { id: string; feature: MdFeatureKey; title: string; page: MdUpdatePage; steps: string[] };

export const MD_UPDATES: readonly MdUpdate[] = [
  { id: '24-plan-after-save', feature: 'planAfterSave', title: 'Plan it after every save', page: 'venues', steps: [
    'Save a place from a screenshot, pasted text, Quick Find or by typing it in.',
    'Tap Add to plan in the window that shows.',
    'Pick New plan (it asks when), or one of your plans.'] },
  { id: '26-plan-privacy', feature: 'planPrivacy', title: 'Choose how new plans start', page: 'settings', steps: [
    "In MD's Settings, pick Public, Private or Ask me under Choose how new plans start.",
    'Create a plan and check it starts that way.',
    'On a private plan you host, tap Show password. Password ideas show when you set one.'] },
  { id: '27-own-stop-time', feature: 'ownStopTime', title: 'Time for your own places', page: 'planner', steps: [
    'Start a plan and pick Own place.',
    'Type a place and a time, then tap Add stop.',
    'The time shows on the stop, and on the plan once it is made.'] },
  { id: '29-offline-plans', feature: 'offlinePlans', title: 'Open plans with no internet', page: 'events', steps: [
    'Open one of your plans while online.',
    'Turn on flight mode and open it again.',
    "It opens with a note that it couldn't refresh."] },
  { id: '30-many-venues', feature: 'multiActions', title: 'More for several venues', page: 'venues', steps: [
    'Tap Select and tick a few venues.',
    'Tap More: Quick Share them as one message, add them to a collection, change their type, add a tag or delete them.'] },
  { id: '31-venue-layouts', feature: 'venueLayouts', title: 'Your layouts when sharing a venue', page: 'venues', steps: [
    'Open a saved venue and tap Share.',
    'Share the usual link, or pick a layout, type a message and tap Send message.',
    "Add {page} to a layout in MD's Settings for the venue's link in the app."] },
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
