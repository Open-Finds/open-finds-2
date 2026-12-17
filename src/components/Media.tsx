import { Play } from 'lucide-react';
import { isVideo } from '../lib/postPhotos';

/** A small photo, or a video's first picture with a play sign over it. */
export function Media({ name, url, className }: { name: string; url: string; className: string }) {
  if (!isVideo(name)) return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className={className} />;
  return <>
    {/* A moment in: a phone shows nothing at the very start. */}
    <video src={`${url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden className={className} />
    <span aria-hidden className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-card text-foreground shadow-1"><Play size={18} fill="currentColor" /></span>
  </>;
}
