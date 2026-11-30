import { Capacitor } from '@capacitor/core';
import { MAX_SCREENSHOTS } from './aiSaveScreenshots';
import { NO_CAPTION_MESSAGE, UserFacingError } from './openai';

/** What AI Save says when a post gave it no caption to read: screenshots are the way forward. */
export const NO_CAPTION_SHOTS = "This post has no caption, so we couldn't save it. Add screenshots that show the venue and we'll try again!";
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
