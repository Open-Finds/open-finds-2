/**
 * Photos chosen in the Add window, on their way to the album they are for: the album page picks them up as it opens.
 * Only in memory, because files cannot be kept.
 */
let waiting: { album: string; files: File[] } | null = null;
export const sendPhotosTo = (album: string, files: File[]) => { waiting = { album, files }; };
export const photosFor = (album: string) => waiting?.album === album ? waiting.files : null;
export const photosTaken = () => { waiting = null; };
