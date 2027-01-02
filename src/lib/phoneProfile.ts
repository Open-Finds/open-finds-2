import { Capacitor } from '@capacitor/core';
import { instagramProfile } from '../../supabase/functions/extract-venue-meta/profile';
import { nativeShare } from './nativeShare';

type ProfileMeta = {
  platform: string;
  contentType: string;
  handle: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  metaDescription: string | null;
  fetched: boolean;
};

/**
 * Instagram refuses our server a venue's profile page but not a phone (23 Dec 2026), so when the server came back without the
 * bio the Android app reads the page itself, once, and picks out the same bio and address the server would have. Only for the
 * profile link somebody shared. On the website, on an older app, or when Instagram refuses the phone too, nothing changes.
 */
export async function withPhoneProfile<T extends ProfileMeta>(meta: T | null): Promise<T | null> {
  if (!meta || meta.platform !== 'instagram' || meta.contentType !== 'profile' || !meta.handle) return meta;
  if (/on Instagram:\s*["“]/i.test(meta.ogDescription ?? '') || Capacitor.getPlatform() !== 'android') return meta;
  try {
    const { html } = await nativeShare.readInstagramProfile({ handle: meta.handle });
    const profile = instagramProfile(html, meta.handle);
    return profile ? { ...meta, ogTitle: profile.title, ogDescription: profile.description, metaDescription: null, fetched: true } : meta;
  } catch (cause) {
    console.warn('[ai-save] the phone could not read the Instagram profile', cause);
    return meta;
  }
}
