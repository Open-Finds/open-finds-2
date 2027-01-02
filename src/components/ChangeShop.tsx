import { useEffect, useState } from 'react';
import type { MemoryPlace, MemoryStop } from '../lib/supabase';
import { memoryProblem } from '../lib/memoryPlaces';
import { PlaceSearch } from './PlaceSearch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** The wrong shop was added: choose the right one, and its photos and rank stay (founder, 25 Dec 2026). */
export function ChangeShop({ stop, onChange, onClose }: { stop: MemoryStop | null; onChange: (stop: MemoryStop, to: MemoryPlace) => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setError(''); }, [stop?.id]);
  const change = async (to: MemoryPlace) => {
    setBusy(true); setError('');
    try { await onChange(stop!, to); onClose(); } catch (e) { setError(memoryProblem(e, 'That could not be saved. Check your connection and try again.')); }
    setBusy(false);
  };
  return <Dialog open={!!stop} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
    <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Which shop should it be?</DialogTitle><DialogDescription>This replaces {stop?.name} in this album. Its photos and rank stay.</DialogDescription></DialogHeader>
      {stop && <PlaceSearch chosen={[stop]} disabled={busy} onAdd={(to) => void change(to)} />}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}</DialogContent>
  </Dialog>;
}
