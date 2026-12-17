import { quokkaArt } from '../lib/looks';
import { useLook } from './ThemeProvider';

/**
 * The quokka inside the Friends window: how to build a collection together (founder, 17 Dec). QuokkaTips waits while
 * a window is open, so this one is part of the window. First it points at Groups, then it says what to do there.
 */
export function GroupsHint({ step, onShow, onDone }: { step: 'point' | 'create'; onShow: () => void; onDone: () => void }) {
  const { look } = useLook();
  return <section aria-label="Tip" className="mb-4 rounded-lg border border-border bg-card p-3 shadow-1">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      <img src={quokkaArt(look.id, 'wave')} alt="" width="262" height="360" className="h-20 w-auto" />
      <p role="status">{step === 'point' ? 'Build one list with a friend, like date nights or a trip. Tap Groups.'
        : 'Name your list, tap Create, then choose who joins. Everyone can add places.'}</p>
    </div>
    <div className="mt-2 flex justify-end gap-1">
      {step === 'point' && <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onDone}>Skip</button>}
      <button type="button" className="btn-secondary btn-sm min-h-11" onClick={step === 'point' ? onShow : onDone}>{step === 'point' ? 'Show me' : 'Got it'}</button>
    </div>
  </section>;
}
