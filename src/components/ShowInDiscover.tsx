import { Switch } from './ui/switch';

/**
 * Whether friends see this plan in Discover, open it and ask to join (founder, 17 Dec). Public plans only.
 * `nameOnly`: turned on before friends could open plans, when hosts were told only the name and day show.
 */
export function ShowInDiscover({ checked, nameOnly, onChange, disabled }: { checked: boolean; nameOnly?: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return <div>
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor="show-in-discover" className="text-label">Show friends in Discover</label>
        <p id="show-in-discover-hint" className="text-small text-muted-foreground">{checked && nameOnly ? 'They see its name and day, nothing else.' : "They see the day, times and places, and can ask to join. You choose who gets in."}</p>
      </div>
      <Switch id="show-in-discover" aria-describedby="show-in-discover-hint" checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
    {checked && nameOnly && <button type="button" className="btn-outline btn-sm mt-2 min-h-11" disabled={disabled} onClick={() => onChange(true)}>Let them open it and ask to join</button>}
  </div>;
}
