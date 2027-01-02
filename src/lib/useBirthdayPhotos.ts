import type { Birthday } from './sharedCalendar';
import { usePostPhotos } from './usePostPhotos';

/** Links to the photos on birthdays, for a list: by person. */
export function useBirthdayPhotos(people: Birthday[]) {
  const names = people.flatMap((p) => p.photo ?? []), { links } = usePostPhotos(names);
  return (p: Birthday) => p.photo ? links?.[names.indexOf(p.photo)] : null;
}
