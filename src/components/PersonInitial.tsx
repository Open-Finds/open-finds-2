/** A person's first letter in a circle, like the guests on an event card. */
export function PersonInitial({ name }: { name: string }) {
  return <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-ai-soft font-extrabold text-ai-soft-foreground">{(name.trim().charAt(0) || '?').toUpperCase()}</span>;
}
