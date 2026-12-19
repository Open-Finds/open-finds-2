import { type MdFeatureKey, type MdSettings, isOn } from './mdSettings';

/** MD's Settings, tracker 18: what's new, newest first, and the steps to test each one. Add a row here with every new feature. */
export type MdUpdatePage = 'planner' | 'venues' | 'events' | 'settings' | 'home';
export type MdUpdate = { id: string; feature: MdFeatureKey; title: string; page: MdUpdatePage; steps: string[] };

export const MD_UPDATES: readonly MdUpdate[] = [
  { id: '34-saved-messages', feature: 'savedMessages', title: 'Saved messages when sharing a plan', page: 'events', steps: [
    'Open one of your plans, tap Share your plan, then Quick Share.',
    'Type a message above the link and tap Save message.',
    'Open Saved messages to use one, or tap the bin to delete it. On a private plan the password goes in too.'] },
  { id: '35-calendar-format', feature: 'calendarFormat', title: 'Your calendar format', page: 'settings', steps: [
    "In MD's Settings, change what the plan's and each stop's calendar items say.",
    'Open a plan, tap Add to Calendar and check the names and notes.'] },
  { id: '36-stop-ends', feature: 'stopEnds', title: 'Finish date and time for stops', page: 'events', steps: [
    'Open one of your plans and tap the pencil on a stop.',
    'Set a finish date or time under Leave at, then Save.',
    'The stop shows both times, and Add to Calendar uses them.'] },
  { id: '36-stop-distances', feature: 'stopDistances', title: 'Distances between stops', page: 'events', steps: [
    'Open a plan with a few stops and tap Show distances.',
    'Each stop shows how far it is from the one before.',
    'Tap a distance to measure from where you are instead.'] },
  { id: '39-nav-motion', feature: 'navMotion', title: 'How the bottom menu moves', page: 'settings', steps: [
    "In MD's Settings, pick Spins, Middle stays or Still.",
    'Try the bottom menu on a few pages.'] },
  { id: '41-shared-checklist', feature: 'eventChecklist', title: 'Shared checklists, headings and templates', page: 'events', steps: [
    'Open a plan and add a checklist with a heading (type it, then tap the H button).',
    "Tap ⋯ on an item: turn on Anyone can tick it, or turn off Guests can see it.",
    'Tap Share checklist, then Save as template, and add a checklist to another plan from it.'] },
  { id: '40-home-layout', feature: 'homeLayout', title: 'Choose your Home page', page: 'settings', steps: [
    "In MD's Settings, tick Upcoming plans (tiles) and move it to the top.",
    'Go to Home and tap a plan tile.'] },
  { id: '32-back-where-i-was', feature: 'backWhereIWas', title: 'Back to where I was', page: 'venues', steps: [
    'Scroll down your saved venues or the Calendar, then open a plan.',
    "Tap the back arrow, or the phone's Back button.",
    'You are back on the same page, at the same spot.'] },
  { id: '33-no-invite-message', feature: 'noInviteMessage', title: 'No invite message when sharing a plan', page: 'events', steps: [
    'Open one of your plans and tap Share your plan.',
    'Tap Quick Share: only the link is sent, without "you in? RSVP here".'] },
  { id: '34-plan-layouts', feature: 'planLayouts', title: 'Your layouts when sharing a plan', page: 'events', steps: [
    'Open one of your plans, tap Share your plan, then Quick Share.',
    'Share the usual invite, or pick a layout, type a message and tap Send message.',
    "Add {stops} to a layout in MD's Settings for the list of stops."] },
  { id: '35-calendar-items', feature: 'calendarItems', title: 'Calendar: the plan and each stop', page: 'events', steps: [
    'Open a plan with a few stops and tap Add to Calendar.',
    'Pick Both, Plan or Stops.',
    'Tap Calendar file to add them all, or Google or Outlook beside each one.'] },
  { id: '36-keep-stop-times', feature: 'keepStopTimes', title: "Keep stop times when the plan's time changes", page: 'events', steps: [
    'Open one of your plans and tap the pencil on the date.',
    'Change the start time, or clear both times for all day, and save.',
    'The stop times stay as they were.'] },
  { id: '37-stop-date', feature: 'stopDate', title: 'Pick a date for a stop', page: 'events', steps: [
    'Open one of your plans and tap the pencil on a stop.',
    'Pick a date (and a time, or leave the time blank), then Save.',
    'Pick a date after the plan ends: the plan gets longer to fit it.'] },
  { id: '38-update-popup', feature: 'updatePopup', title: 'New settings pop-up', page: 'settings', steps: [
    "Turn it on in MD's Settings, then close the app fully and open it again.",
    'A pop-up lists the new features with their switches.',
    "Try See all MD's Settings, Remind me later, and Close, don't show again."] },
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

/** Tracker 38: new MD features that still need turning on, and that the pop-up wasn't told to stop showing. */
export function newSettings(settings: MdSettings): MdUpdate[] {
  if (!isOn(settings, 'updatePopup')) return [];
  return MD_UPDATES.filter(update => !settings.popupSeen.includes(update.id) && !settings.features[update.feature]);
}
