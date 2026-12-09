import { Capacitor } from '@capacitor/core';
import { MAX_SCREENSHOTS } from './aiSaveScreenshots';
import { NO_CAPTION_MESSAGE, UserFacingError } from './openai';

/**
 * What AI Save says when it could not read a post's caption: screenshots are the way forward. Usually the post has a caption
 * and the platform did not let our server read it (3 Dec 2026), so it never says the post has none.
 */
export const NO_CAPTION_SHOTS = "We couldn't read this post's caption. Add screenshots that show the venue and we'll try again!";
/** What AI Save says when it read the post but found no venue in it. */
export const NOT_FOUND_SHOTS = "Sorry, we couldn't AI Save this. Add screenshots and we'll try again!";

/** Whether AI Save stopped because the post had no caption it could read. */
export function isNoCaption(cause: unknown): boolean {
  return cause instanceof UserFacingError && cause.message === NO_CAPTION_MESSAGE;
}

/**
 * How people learn the feature exists: picking several screenshots here always works; on Android they can also share
 * them from their gallery (the share target takes up to MAX_SCREENSHOTS pictures, see ShareActivity).
 */
export function screenshotTip(): string {
  return Capacitor.getPlatform() === 'android'
    ? `Tip: select up to ${MAX_SCREENSHOTS} screenshots in your gallery, tap Share, then pick The Unsaved.`
    : `Tip: you can pick up to ${MAX_SCREENSHOTS} screenshots at once.`;
}
