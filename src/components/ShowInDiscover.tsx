import { Switch } from './ui/switch';

/** Whether friends see that this plan was made: its name and day, nothing else (founder, 17 Dec). Public plans only. */
export function ShowInDiscover({ checked, onChange, disabled }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return <div className="flex items-center justify-between gap-3">
    <div className="min-w-0">
      <label htmlFor="show-in-discover" className="text-label">Show friends in Discover</label>
      <p id="show-in-discover-hint" className="text-small text-muted-foreground">They see its name and day, not where it is or who's going.</p>
    </div>
    <Switch id="show-in-discover" aria-describedby="show-in-discover-hint" checked={checked} disabled={disabled} onCheckedChange={onChange} />
  </div>;
}
