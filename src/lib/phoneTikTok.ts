import { Capacitor } from '@capacitor/core';
import { tiktokPost, tiktokPostLink } from '../../supabase/functions/extract-venue-meta/tiktok';
import { nativeShare } from './nativeShare';

type PostMeta = {
  platform: string;
  url: string;
  handle: string | null;
  ogDescription: string | null;
  metaDescription: string | null;
  oembedTitle: string | null;
  oembedAuthor: string | null;
  fetched: boolean;
};

/**
 * TikTok sometimes shows our server a robot check instead of the post. When the server came back without a caption, the
 * Android app opens the post's public page itself, once, and reads the caption the server would have. TikTok posts only. On the
 * website, on an older app, or when TikTok refuses the phone too, nothing changes.
 */
export async function withPhoneTikTok<T extends PostMeta>(meta: T | null): Promise<T | null> {
  if (!meta || meta.platform !== 'tiktok' || Capacitor.getPlatform() !== 'android') return meta;
  if ([meta.ogDescription, meta.oembedTitle, meta.metaDescription].some(text => text?.trim())) return meta;
  const post = tiktokPostLink(meta.url);
  if (!post) return meta;
  try {
    const { html } = await nativeShare.readTikTokPost(post);
    const read = tiktokPost(html, meta.url);
    return read
      ? { ...meta, oembedTitle: read.caption, oembedAuthor: meta.oembedAuthor ?? read.author, handle: meta.handle ?? read.handle, fetched: true }
      : meta;
  } catch (cause) {
    console.warn('[ai-save] the phone could not read the TikTok post', cause);
    return meta;
  }
}
