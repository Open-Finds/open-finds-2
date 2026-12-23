import { Check } from 'lucide-react';
import type { FriendWithProfile } from '../lib/supabase';
import { PersonInitial } from './PersonInitial';

/** Tick who was there, on the page itself. */
export function FriendPicker({ friends, chosen, disabled, onChange, onAddFriends }: {
  friends: FriendWithProfile[]; chosen: string[]; disabled?: boolean; onChange: (ids: string[]) => void; onAddFriends: () => void;
}) {
  if (!friends.length) return <div className="text-small text-muted-foreground">
    <p>Add friends in the app first, then they can join your memories.</p>
    <button type="button" className="btn-outline btn-sm mt-2 min-h-11" onClick={onAddFriends}>Add friends</button>
  </div>;
  return <ul className="divide-y divide-border">{friends.map((f) => {
    const on = chosen.includes(f.user_id);
    return <li key={f.user_id}><button type="button" role="checkbox" aria-checked={on} disabled={disabled} className="flex min-h-14 w-full items-center gap-3 py-2 text-left font-semibold"
      onClick={() => onChange(on ? chosen.filter((id) => id !== f.user_id) : [...chosen, f.user_id])}>
      <PersonInitial name={f.display_name} /><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{f.display_name}</span>
      <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-sm border-2 ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>{on && <Check size={18} strokeWidth={3} />}</span>
    </button></li>;
  })}</ul>;
}
