import { useEffect, useRef, useState } from 'react';
import { readCached, writeCached } from './cache';
import { fetchAhead, stopLoading, wholeVideo } from './videoStore';

/**
 * A still picture for a video, made once on this phone and kept. Small pictures used to be players themselves, and an
 * album with a few videos had a dozen of them open, which made the one being watched stutter (founder, 25 Dec 2026).
 */
const KEY = 'video-stills', KEEP = 30, SIDE = 480;
type Stills = Record<string, string>;
const known = (name: string) => readCached<Stills>(KEY)?.[name];

function draw(url: string): Promise<string> {
  const video = document.createElement('video');
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('too slow')), 12_000);
    video.muted = true; video.playsInline = true; video.preload = 'auto'; video.crossOrigin = 'anonymous';
    video.onerror = () => { clearTimeout(timer); reject(new Error('not readable')); };
    const take = () => {
      clearTimeout(timer);
      try {
        const scale = Math.min(1, SIDE / Math.max(video.videoWidth, video.videoHeight)), canvas = document.createElement('canvas');
        canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      } catch (e) { reject(e); }
    };
    // A moment in: the very first picture is often black.
    video.onloadeddata = () => { video.onseeked = take; video.currentTime = 0.1; };
    video.src = url;
  }).finally(() => { video.onerror = null; video.removeAttribute('src'); video.load(); });
}

/** One at a time, and each only once however many places ask for it. */
let line: Promise<unknown> = Promise.resolve();
const asked = new Map<string, Promise<string | null>>();
function still(name: string, url: string) {
  const before = asked.get(name);
  if (before) return before;
  const work = line.then(() => draw(url)).then((picture) => {
    writeCached(KEY, Object.fromEntries([...Object.entries(readCached<Stills>(KEY) ?? {}).filter(([n]) => n !== name), [name, picture]].slice(-KEEP)));
    return picture;
  }, () => { asked.delete(name); return null; });
  asked.set(name, work); line = work;
  return work;
}

export function useVideoStill(name: string | null, url: string | null | undefined): string | null {
  const [picture, setPicture] = useState<{ name: string; url: string } | null>(null);
  useEffect(() => {
    if (!name || !url || known(name)) return;
    let live = true;
    void still(name, url).then((made) => { if (live && made) setPicture({ name, url: made }); });
    return () => { live = false; };
  }, [name, url]);
  if (!name) return null;
  return known(name) ?? (picture?.name === name ? picture.url : null);
}

/** Stills of several videos by name, for places that only take a picture. Each shows once it is made. */
export function useVideoStills(videos: { name: string; url: string | null | undefined }[]): (name: string) => string | null {
  const [made, setMade] = useState<Stills>({});
  const wanted = videos.filter((v) => v.url).map((v) => `${v.name} ${v.url}`).join('\n');
  useEffect(() => {
    let live = true;
    for (const line of wanted ? wanted.split('\n') : []) {
      const [name, url] = line.split(' ');
      if (!known(name)) void still(name, url).then((picture) => { if (live && picture) setMade((now) => ({ ...now, [name]: picture })); });
    }
    return () => { live = false; };
  }, [wanted]);
  return (name) => known(name) ?? made[name] ?? null;
}

/** Longer than this and it plays as it arrives instead. */
const PATIENCE = 4000;
/** The whole clip before it plays, so a slow connection can't make it stop and start. At once when it is on this phone; null while it loads. */
export function useWholeVideo(name: string, url: string): string | null {
  const [ready, setReady] = useState<{ from: string; url: string } | null>(null);
  useEffect(() => {
    let mine = '', live = true;
    const instead = () => { if (live && !mine) { stopLoading(name); setReady({ from: name, url: link.current }); } }, timer = setTimeout(instead, PATIENCE);
    wholeVideo(name, link.current).then((blob) => { if (live) { mine = URL.createObjectURL(blob); setReady((now) => now?.from === name ? now : { from: name, url: mine }); } }, instead)
      .finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); if (mine) URL.revokeObjectURL(mine); };
  }, [name]);
  // The link itself is a new one now and then: that is no reason to start again.
  const link = useRef(url);
  link.current = url;
  return ready?.from === name ? ready.url : null;
}

/** An album's videos, fetched while it is being looked at, once its stills are made. */
export function useVideosAhead(videos: { name: string; url: string | null | undefined }[]) {
  const wanted = videos.filter((v) => v.url).map((v) => `${v.name} ${v.url}`).join('\n');
  useEffect(() => {
    if (!wanted) return;
    let stop = () => {}, live = true;
    // Behind the stills: those are what is on screen.
    const timer = setTimeout(() => { void line.then(() => { if (live) stop = fetchAhead(wanted.split('\n').map((v) => { const [name, url] = v.split(' '); return { name, url }; })); }); }, 300);
    return () => { live = false; clearTimeout(timer); stop(); };
  }, [wanted]);
}
