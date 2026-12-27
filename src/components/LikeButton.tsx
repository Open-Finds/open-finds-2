import { useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { setPlaceLiked } from '../lib/placeSocial';

export type Liking = { liked: boolean; likes: number };
/** A heart on a place. It fills at once, and goes back if it could not be saved. */
export function LikeButton({ placeId, name, value, className, onChange, onProblem, onLogin }: {
  placeId: string; name: string; value: Liking; className: string; onChange: (value: Liking) => void; onProblem: (text: string) => void; /** Signed out. */ onLogin?: () => void;
}) {
  const busy = useRef(false), [popped, setPopped] = useState(false), { liked, likes } = value;
  const tap = async () => {
    if (onLogin) { onLogin(); return; }
    if (busy.current) return;
    busy.current = true; setPopped(!liked);
    onChange({ liked: !liked, likes: Math.max(0, likes + (liked ? -1 : 1)) });
    try { await setPlaceLiked(placeId, !liked); }
    catch { onChange(value); onProblem(`Couldn’t ${liked ? 'take back your like' : `like ${name}`}. Check your connection and try again.`); }
    busy.current = false;
  };
  return <button type="button" className={className} aria-pressed={liked} aria-label={`Like ${name}${likes ? `, ${likes} ${likes === 1 ? 'like' : 'likes'}` : ''}`} onClick={() => void tap()}>
    <Heart size={19} aria-hidden fill={liked ? 'currentColor' : 'none'} className={`${liked ? 'text-primary' : ''} ${popped ? 'duration-200 animate-in zoom-in-50 motion-reduce:animate-none' : ''}`} /><span className="tabular-nums">{likes || 'Like'}</span></button>;
}
