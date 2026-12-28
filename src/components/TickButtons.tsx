/** Any of a few short answers, each on or off: the solid orange frame of what is chosen. */
export function TickButtons<K extends string>({ label, options, chosen, none, disabled, onChange }: {
  /** For a screen reader. */ label: string; options: { key: K; label: string }[]; chosen: K[]; /** Words for having none of them. */ none?: string; disabled?: boolean; onChange: (next: K[]) => void;
}) {
  const button = (on: boolean, words: string, press: () => void) => <button key={words} type="button" aria-pressed={on} disabled={disabled} onClick={press}
    className={`min-h-12 rounded-md border bg-card px-2 text-small font-semibold ${on ? 'border-primary ring-2 ring-inset ring-primary' : 'border-border'}`}>{words}</button>;
  return <div role="group" aria-label={label} className="grid grid-cols-2 gap-2">
    {options.map((o) => button(chosen.includes(o.key), o.label, () => onChange(options.map((x) => x.key).filter((k) => k === o.key ? !chosen.includes(k) : chosen.includes(k)))))}
    {none && button(!chosen.length, none, () => onChange([]))}
  </div>;
}
