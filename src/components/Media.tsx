import { Loader2, Play } from 'lucide-react';
import { isVideo } from '../lib/postPhotos';
import { useVideoStill, useWholeVideo } from '../lib/videoStill';

/** A small photo, or a still of a video with a play sign over it. */
export function Media({ name, url, className }: { name: string; url: string; className: string }) {
  const video = isVideo(name), still = useVideoStill(video ? name : null, url);
  if (!video) return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className={className} />;
  return <>
    {still ? <img src={still} alt="" className={className} /> : <span className={`${className} block bg-muted`} />}
    <span aria-hidden className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-card text-foreground shadow-1"><Play size={18} fill="currentColor" /></span>
  </>;
}

/** The one video being watched. Every other one is a still. */
export function VideoPlayer({ name, url, label, className, autoPlay }: { name: string; url: string; label: string; className: string; autoPlay?: boolean }) {
  const still = useVideoStill(name, url), ready = useWholeVideo(name, url);
  if (ready) return <video src={ready} poster={still ?? undefined} controls autoPlay={autoPlay} playsInline preload="auto" aria-label={label} className={className} />;
  return <span className="relative grid size-full min-h-48 place-items-center">{still && <img src={still} alt="" className={className} />}
    <span role="status" className="absolute grid size-14 place-items-center rounded-full bg-card text-foreground shadow-1"><Loader2 size={24} className="animate-spin" aria-hidden /><span className="sr-only">Loading the video</span></span></span>;
}
