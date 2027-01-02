import { useState } from 'react';
import { setPhotoLiked } from './supabase';
import type { Shot } from './albums';
import { sharePhoto } from './sharePicture';

export type Note = { bad: boolean; text: string };
/** Loving and sharing one album photo, and what to say about it. */
export function usePhotoActions(onPatch: (id: string, next: Partial<Shot>) => void) {
  const [liking, setLiking] = useState(false), [sharing, setSharing] = useState(false), [note, setNote] = useState<Note | null>(null);
  const like = async (shot: Shot) => {
    if (liking || shot.likes === null) return;
    const before = { liked: shot.liked, likes: shot.likes }, next = !shot.liked;
    setLiking(true); setNote(null);
    // The heart changes at once, and back again if it couldn't be saved.
    onPatch(shot.id, { liked: next, likes: Math.max(0, before.likes + (next ? 1 : -1)) });
    try { await setPhotoLiked(shot.id, next); } catch { onPatch(shot.id, before); setNote({ bad: true, text: 'That could not be saved. Try again.' }); }
    setLiking(false);
  };
  const share = async (shot: Shot, url: string) => {
    setSharing(true); setNote(null);
    try { if (await sharePhoto(url, shot.title) === 'saved') setNote({ bad: false, text: 'Saved to your downloads.' }); }
    catch { setNote({ bad: true, text: 'That photo could not be shared. Check your connection and try again.' }); }
    setSharing(false);
  };
  return { like, share, sharing, note, setNote };
}
