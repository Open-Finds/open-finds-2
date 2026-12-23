import { Switch } from './ui/switch';

/** Who can see a memory: only the people in it, until this is on. */
export function ShowToFriends({ shared, disabled, onChange }: { shared: boolean; disabled?: boolean; onChange: (shared: boolean) => void }) {
  return <label className="mt-5 flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t border-border pt-4">
    <span><span className="block font-semibold">Show to all my friends</span><span className="block text-small text-muted-foreground">{shared ? 'On: every friend of yours sees it in Discover.' : 'Off: only the people in it can see it.'}</span></span>
    <Switch checked={shared} disabled={disabled} onCheckedChange={onChange} aria-label="Show to all my friends" className="shrink-0" />
  </label>;
}
