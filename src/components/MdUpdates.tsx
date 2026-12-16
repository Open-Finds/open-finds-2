import { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkle, X } from 'lucide-react';
import { Button } from './ui/button';
import { MD_UPDATES, seen, unseenUpdates, type MdUpdate } from '../lib/mdUpdates';
import { useMdSettings } from '../lib/mdSettings';

/** MD's Settings, tracker 18: new features, listed at the top of Notifications until they're opened or cleared. */
export function MdUpdateNotices({ owner, onTry }: { owner?: string; onTry: (update: MdUpdate) => void }) {
  const { settings, update } = useMdSettings(owner);
  const updates = unseenUpdates(settings);
  if (!owner || !updates.length) return null;
  return <section aria-label="New updates" className="mb-4 space-y-2">
    <div className="flex items-center justify-between gap-3"><h2 className="text-label">New to test</h2>
      <Button type="button" variant="ghost" size="sm" onClick={() => void update(seen(settings, MD_UPDATES.map(item => item.id)))}>Clear all</Button></div>
    {updates.map(item => <div key={item.id} className="flex items-stretch gap-1 rounded-md border border-border bg-card">
      <button type="button" className="flex min-w-0 flex-1 items-start gap-3 rounded-md p-4 text-left" onClick={() => {
        // Opening it switches the feature on: there is nothing to test while it's off.
        void update({ ...seen(settings, [item.id]), features: { ...settings.features, [item.feature]: true } });
        onTry(item);
      }}>
        <Sparkle size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-info" />
        <span className="min-w-0"><span className="block break-words text-label text-foreground">{item.title}</span>
          <span className="mt-0.5 block text-small text-muted-foreground">Tap to turn it on and test it, step by step.</span></span>
      </button>
      <button type="button" aria-label={`Clear ${item.title}`} onClick={() => void update(seen(settings, [item.id]))}
        className="flex size-11 shrink-0 items-center justify-center self-center rounded-full text-muted-foreground hover:bg-muted"><X size={18} aria-hidden="true" /></button>
    </div>)}
  </section>;
}

/** The steps, over the page being tested, until closed. It folds away so it never hides what's under it. */
export function MdUpdateGuide({ update, onClose }: { update: MdUpdate; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [folded, setFolded] = useState(false);
  const last = step === update.steps.length - 1;
  return <section aria-label={`Testing: ${update.title}`} className="fixed inset-x-4 top-[calc(env(safe-area-inset-top,0px)+4.5rem)] z-40 mx-auto max-w-md rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-3">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <p className="min-w-0 truncate text-label">{update.title}</p>
      <span className="flex shrink-0">
        <Button type="button" size="icon" variant="ghost" aria-expanded={!folded} aria-label={folded ? 'Show the steps' : 'Fold the steps away'} onClick={() => setFolded(!folded)}>{folded ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}</Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Close the steps" onClick={onClose}><X aria-hidden="true" /></Button>
      </span>
    </div>
    {!folded && <>
      <p aria-live="polite" className="text-small"><span className="tabular-nums text-muted-foreground">Step {step + 1} of {update.steps.length}. </span>{update.steps[step]}</p>
      <div className="mt-2 flex justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={!step} onClick={() => setStep(step - 1)}>Back</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => last ? onClose() : setStep(step + 1)}>{last ? 'Done' : 'Next step'}</Button>
      </div>
    </>}
  </section>;
}
