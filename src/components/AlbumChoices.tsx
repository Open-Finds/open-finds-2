import { useState, type ReactNode } from 'react';
import { Check, Crown, Lock, Plus, Users } from 'lucide-react';
import type { FriendWithProfile } from '../lib/supabase';
import { nameList } from '../lib/friendActivity';
import { TIER_LOOK } from '../lib/ranking';
import { Face } from './Face';
import { FriendPicker } from './FriendPicker';
import { Switch } from './ui/switch';

/* What an album is: its kind, who is in it, and who sees it. In the window for a new one and in Album options (founder, 25 Dec 2026). */

const line = <span className="rounded-sm bg-muted" />;
const pictures = {
  photos: <span className="grid h-16 grid-cols-[2fr_1fr] grid-rows-2 gap-1"><span className="row-span-2 rounded-sm bg-info-soft" /><span className="rounded-sm bg-ai-soft" /><span className="rounded-sm bg-primary-soft" /></span>,
  tiers: <span className="grid h-16 grid-rows-3 gap-1">{(['S', 'A', 'B'] as const).map((t) => <span key={t} className="grid grid-cols-[1.4rem_1fr] gap-1"><span className={`look-heading grid place-items-center rounded-sm text-xs leading-none ${TIER_LOOK[t]}`}>{t}</span>{line}</span>)}</span>,
  numbers: <span className="grid h-16 grid-rows-3 gap-1">{[1, 2, 3].map((n) => <span key={n} className="grid grid-cols-[1.4rem_1fr] gap-1"><span className="look-heading grid place-items-center text-xs leading-none">{n === 1 ? <Crown size={14} strokeWidth={2.6} className="text-info" /> : n}</span>{line}</span>)}</span>,
};
/** A picture of what it looks like, with its name under it. */
export function KindCard({ kind, on, tick, disabled, onClick, children }: { kind: keyof typeof pictures; on: boolean; /** Each can be on or off, so it shows a tick. */ tick?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={`relative rounded-lg border-2 p-2 text-center text-small font-semibold ${on ? 'border-primary bg-primary-soft' : 'border-border bg-card'}`}>
    <span aria-hidden className="mb-1.5 block overflow-hidden rounded-md">{pictures[kind]}</span>{children}
    {tick && on && <span aria-hidden className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={15} strokeWidth={3.2} /></span>}</button>;
}

/** Mates as faces: a tap adds or removes one. More opens the whole list. */
export function MateFaces({ friends, chosen, disabled, onChange, onAddFriends }: { friends: FriendWithProfile[]; chosen: string[]; disabled?: boolean; onChange: (ids: string[]) => void; onAddFriends: () => void }) {
  const [all, setAll] = useState(false);
  // In the order they had when this opened, so nobody moves under a finger.
  const [first] = useState(() => [...friends].sort((a, b) => Number(chosen.includes(b.user_id)) - Number(chosen.includes(a.user_id))).map((f) => f.user_id));
  if (!friends.length || all) return <FriendPicker friends={friends} chosen={chosen} disabled={disabled} onChange={onChange} onAddFriends={onAddFriends} />;
  const known = first.flatMap((id) => friends.find((f) => f.user_id === id) ?? []), shown = known.slice(0, known.length > 4 ? 3 : 4), more = chosen.filter((id) => !shown.some((f) => f.user_id === id)).length;
  return <div className="flex gap-3">{shown.map((f) => { const on = chosen.includes(f.user_id);
    return <button key={f.user_id} type="button" aria-pressed={on} aria-label={f.display_name} disabled={disabled} className="grid w-16 min-w-0 justify-items-center gap-1 text-small font-semibold" onClick={() => onChange(on ? chosen.filter((id) => id !== f.user_id) : [...chosen, f.user_id])}>
      <span className={`relative rounded-full border-[3px] p-0.5 ${on ? 'border-primary' : 'border-transparent'}`}><Face name={f.display_name} className="size-11 text-subheading" />
        {on && <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={13} strokeWidth={3.4} /></span>}</span>
      <span aria-hidden className="w-full truncate text-center">{f.display_name.trim().split(/\s+/)[0]}</span></button>; })}
    {known.length > shown.length && <button type="button" disabled={disabled} className="grid w-16 justify-items-center gap-1 text-small font-semibold" onClick={() => setAll(true)}><span aria-hidden className="m-[5px] grid size-11 place-items-center rounded-full bg-muted">{more ? `+${more}` : <Plus size={20} />}</span>More</button>}</div>;
}

/** Private or shared. The words fade from one to the other, and say who will see it. */
export function AlbumPrivacy({ shared, people, disabled, onChange }: { shared: boolean; /** Who is in it besides me. */ people: string[]; disabled?: boolean; onChange: (shared: boolean) => void }) {
  const words = (on: boolean, icon: ReactNode, title: string, about: string) => <span aria-hidden={!on} className={`col-start-1 row-start-1 flex items-center gap-3 transition duration-200 motion-reduce:transition-none ${on ? '' : 'invisible translate-y-2 opacity-0'}`}>{icon}<span><span className="block font-semibold">{title}</span><span className="block text-small text-muted-foreground">{about}</span></span></span>;
  return <label className="flex min-h-14 cursor-pointer items-center gap-3 border-t border-border pt-4">
    <span className="grid min-w-0 flex-1">{words(!shared, <Lock size={21} className="shrink-0 text-info" aria-hidden />, 'Private', people.length ? `Only ${nameList([...people.map((name) => ({ name })), { name: 'you' }])} can see it.` : 'Only you can see it.')}{words(shared, <Users size={21} className="shrink-0 text-info" aria-hidden />, 'Shared', 'All your friends can see it.')}</span>
    <Switch checked={shared} disabled={disabled} onCheckedChange={onChange} aria-label="Share with all your friends" className="shrink-0" />
  </label>;
}
