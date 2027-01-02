/**
 * An event whose date hasn't been decided (founder, 17 Dec: "Decide later"). It's stored with the columns there are, like
 * all day (allDay.ts): a far-off date that stands for "no date yet". A real date, not an empty one, because apps already
 * on people's phones crash without one, and it keeps the event among the upcoming ones everywhere.
 * api/_page.js has its own copy of the date for link previews.
 */
export const NO_DATE = '2099-12-31';
export const NO_DATE_LABEL = 'Date to be decided';

export function isUndecided(event: { date: string }): boolean {
  return event.date === NO_DATE;
}
