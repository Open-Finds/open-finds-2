import { useState } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { GripVertical, ListChecks, Plus, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ConfirmDialog } from './ConfirmDialog';
import { CHECKLIST_MAX, CHECKLIST_TEXT_MAX, type ChecklistItem } from '../lib/mdPlanExtras';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/**
 * MD's Settings, tracker 21: an event's checklist. Nothing but an Add button until the host adds one; then either a
 * View checklist button opening a window, or the list on the page. The host and co-hosts change it; others read it.
 */
export function MdChecklist({ items, view, canEdit, onSave }: {
  items: ChecklistItem[] | null; view: 'popup' | 'page'; canEdit: boolean;
  /** Saves the whole list; null removes it. Rejects when it couldn't be saved. */
  onSave: (items: ChecklistItem[] | null) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const save = async (next: ChecklistItem[] | null) => {
    setError('');
    try { await onSave(next); } catch { setError("Couldn't save the checklist. Check your internet and try again."); }
  };
  if (!items) return canEdit ? <div className="mt-4">
    <Button type="button" variant="outline" className="w-full" onClick={() => { if (view === 'popup') setOpen(true); void save([]); }}><ListChecks aria-hidden="true" />Add a checklist</Button>
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </div> : null;

  const done = items.filter(item => item.done).length;
  const body = <>
    <ChecklistItems items={items} canEdit={canEdit} onChange={next => void save(next)} />
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {canEdit && <Button type="button" variant="ghost" size="sm" className="justify-self-start text-destructive-text" onClick={() => setRemoving(true)}><Trash2 aria-hidden="true" />Remove checklist</Button>}
  </>;
  return <>
    {view === 'page' ? <section className="mt-4 grid gap-3 rounded-lg border border-border bg-card p-5" aria-labelledby="checklist-heading">
      <h2 id="checklist-heading" className="flex items-baseline justify-between gap-3 text-subheading text-foreground">Checklist <span className="text-small font-normal tabular-nums text-muted-foreground">{done} of {items.length} done</span></h2>
      {body}
    </section> : <>
      <Button type="button" variant="outline" className="mt-4 w-full" onClick={() => setOpen(true)}><ListChecks aria-hidden="true" />View checklist <span className="tabular-nums text-muted-foreground">{done}/{items.length}</span></Button>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent>
        <DialogHeader><DialogTitle>Checklist</DialogTitle><DialogDescription className="tabular-nums">{done} of {items.length} done</DialogDescription></DialogHeader>
        <div className="grid min-w-0 gap-3">{body}</div>
      </DialogContent></Dialog>
    </>}
    <ConfirmDialog open={removing} onOpenChange={setRemoving} title="Remove this checklist?" body="Every item on it is deleted, for everyone who can see this event."
      confirm="Remove checklist" onConfirm={async () => { setOpen(false); await save(null); }} />
  </>;
}

function ChecklistItems({ items, canEdit, onChange }: { items: ChecklistItem[]; canEdit: boolean; onChange: (items: ChecklistItem[]) => void }) {
  const [text, setText] = useState('');
  // While dragging, the order is kept here and saved once, when it's let go.
  const [dragged, setDragged] = useState<string[] | null>(null);
  const shown = dragged ? dragged.map(id => items.find(item => item.id === id)).filter((item): item is ChecklistItem => !!item) : items;
  const change = (id: string, patch: Partial<ChecklistItem>) => onChange(items.map(item => item.id === id ? { ...item, ...patch } : item));
  const move = (index: number, by: number) => {
    const next = [...items];
    if (!next[index + by]) return;
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  const add = () => {
    const value = text.trim();
    if (!value || items.length >= CHECKLIST_MAX) return;
    onChange([...items, { id: newId(), text: value, done: false }]);
    setText('');
  };
  return <>
    {!items.length && <p className="text-small text-muted-foreground">Nothing on the list yet.</p>}
    <Reorder.Group as="ul" axis="y" values={shown.map(item => item.id)} onReorder={setDragged} className="grid min-w-0 gap-1" aria-label="Checklist items">
      {shown.map((item, index) => <ChecklistRow key={item.id} item={item} index={index} total={items.length} canEdit={canEdit}
        onChange={patch => change(item.id, patch)} onMove={by => move(index, by)} onRemove={() => onChange(items.filter(other => other.id !== item.id))}
        onDrop={() => { if (dragged) onChange(shown); setDragged(null); }} />)}
    </Reorder.Group>
    {canEdit && <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <Input aria-label="New checklist item" placeholder="Add an item" maxLength={CHECKLIST_TEXT_MAX} value={text} enterKeyHint="done" onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
      <Button type="button" size="icon" variant="outline" aria-label="Add item" disabled={!text.trim() || items.length >= CHECKLIST_MAX} onClick={add}><Plus aria-hidden="true" /></Button>
    </div>}
  </>;
}

function ChecklistRow({ item, index, total, canEdit, onChange, onMove, onRemove, onDrop }: {
  item: ChecklistItem; index: number; total: number; canEdit: boolean;
  onChange: (patch: Partial<ChecklistItem>) => void; onMove: (by: number) => void; onRemove: () => void; onDrop: () => void;
}) {
  const controls = useDragControls();
  // Tap the text to edit it. Saved when they finish typing; emptied, it goes back to what it was (the bin removes an item).
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);
  return <Reorder.Item value={item.id} dragListener={false} dragControls={controls} onDragEnd={onDrop} className="relative flex min-w-0 list-none items-center gap-2 bg-card">
    <Checkbox aria-label={`${item.text}, done`} checked={item.done} disabled={!canEdit} onCheckedChange={on => onChange({ done: on === true })} className="shrink-0" />
    {editing ? <Input autoFocus aria-label={`Edit ${item.text}`} className="min-w-0 flex-1" maxLength={CHECKLIST_TEXT_MAX} value={text} enterKeyHint="done"
      onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
      onBlur={() => { setEditing(false); const value = text.trim(); if (value && value !== item.text) onChange({ text: value }); }} />
      : canEdit ? <button type="button" aria-label={`Edit ${item.text}`} onClick={() => { setText(item.text); setEditing(true); }}
        className={`min-h-11 min-w-0 flex-1 break-words rounded-sm py-2 text-left text-body ${item.done ? 'text-muted-foreground line-through' : ''}`}>{item.text}</button>
      : <span className={`min-w-0 flex-1 break-words py-2 text-body ${item.done ? 'text-muted-foreground line-through' : ''}`}>{item.text}</span>}
    {canEdit && <span className="flex shrink-0">
      <button type="button" className="btn-ghost h-11 w-8 touch-none p-0 text-muted-foreground" style={{ touchAction: 'none' }} onPointerDown={event => controls.start(event)}
        onKeyDown={event => { const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0; if (by) { event.preventDefault(); onMove(by); } }}
        aria-label={`Reorder ${item.text}, item ${index + 1} of ${total}. Drag, or use the arrow keys.`}><GripVertical size={18} aria-hidden="true" /></button>
      <button type="button" className="btn-ghost size-11 p-0 text-destructive-text" aria-label={`Remove ${item.text}`} onClick={onRemove}><Trash2 size={16} aria-hidden="true" /></button>
    </span>}
  </Reorder.Item>;
}

/** The settings page's example of each way of showing it. */
export function ChecklistPreview({ view }: { view: 'popup' | 'page' }) {
  const list = <span className="grid gap-1">
    {['Book a table', 'Bring a jacket'].map((text, i) => <span key={text} className="flex items-center gap-2 text-small"><Checkbox checked={i === 0} disabled tabIndex={-1} aria-hidden="true" />{text}</span>)}
  </span>;
  return <div className="grid gap-2 rounded-md bg-muted p-3" role="img" aria-label={view === 'popup' ? 'Example: a View checklist button on the event, which opens the list in a window' : 'Example: the checklist shown on the event page itself'}>
    <p className="text-label">Friday dinner</p>
    {view === 'popup' ? <>
      <span className="flex min-h-9 items-center justify-center gap-2 rounded-md border border-input bg-card text-small"><ListChecks size={16} aria-hidden="true" />View checklist 1/2</span>
      <span className="text-center text-small text-muted-foreground">↓ opens</span>
      <span className="mx-3 rounded-lg border border-border bg-popover p-3 shadow-2">{list}</span>
    </> : <span className="grid gap-2 rounded-lg border border-border bg-card p-3"><span className="text-label">Checklist</span>{list}</span>}
  </div>;
}
