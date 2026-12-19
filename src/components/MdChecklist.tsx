import { useState } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { BookmarkPlus, EyeOff, GripVertical, HandHelping, Heading, ListChecks, MoreHorizontal, Plus, Share2, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ConfirmDialog } from './ConfirmDialog';
import { CHECKLIST_MAX, CHECKLIST_TEXT_MAX, type ChecklistItem, type ChecklistMark, type SharedChecklistItem } from '../lib/mdPlanExtras';
import { TEMPLATES_MAX, useMdSettings, type ChecklistTemplate } from '../lib/mdSettings';
import { checklistShareText, fromTemplate, newChecklistId, toTemplateItems } from '../lib/mdChecklist';
import { shareOrCopy } from '../lib/invite';

type Mark = (itemId: string, mark: ChecklistMark) => Promise<void>;
type Shown = ChecklistItem | SharedChecklistItem;
const NOTE_MAX = 500;

/**
 * MD's Settings, tracker 21: an event's checklist. Nothing but an Add button until the host adds one; then either a
 * View checklist button opening a window, or the list on the page. The host and co-hosts change it.
 * Tracker 41: headings, templates, Share checklist, items guests can't see, items anyone can tick to say they've got
 * it (ticked for everyone), and notes, shared or not. Guests see the shared items and tick them for themselves.
 */
export function MdChecklist({ items, view, canEdit, onSave, shared = null, onMark, title = 'Plan', link = '', owner }: {
  items: ChecklistItem[] | null; view: 'popup' | 'page'; canEdit: boolean;
  /** Saves the whole list; null removes it. Rejects when it couldn't be saved. */
  onSave: (items: ChecklistItem[] | null) => Promise<void>;
  /** Tracker 41: what guests see, with who has got each item. A guest's list; on the host's, who has got what. */
  shared?: SharedChecklistItem[] | null;
  /** Your own tick or note on a shared item. Missing when signed out. */
  onMark?: Mark;
  title?: string; link?: string;
  /** The signed-in account, for templates. */
  owner?: string;
}) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { settings, update } = useMdSettings(owner);
  const templates = settings.checklistTemplates ?? [];
  const newShared = settings.checklistNewShared !== false;
  const save = async (next: ChecklistItem[] | null) => {
    setError(''); setNotice('');
    try { await onSave(next); } catch { setError("Couldn't save the checklist. Check your internet and try again."); }
  };
  const mark: Mark | undefined = onMark && (async (itemId, value) => {
    setError(''); setNotice('');
    try { await onMark(itemId, value); } catch { setError("Couldn't save that. Check your internet and try again."); }
  });
  const byId = new Map((shared ?? []).map(item => [item.id, item]));
  const start = (first: ChecklistItem[]) => { setChoosing(false); if (view === 'popup') setOpen(true); void save(first); };

  if (canEdit && !items) return <div className="mt-4">
    <Button type="button" variant="outline" className="w-full" onClick={() => owner && templates.length ? setChoosing(true) : start([])}><ListChecks aria-hidden="true" />Add a checklist</Button>
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
    <Dialog open={choosing} onOpenChange={setChoosing}><DialogContent>
      <DialogHeader><DialogTitle>Add a checklist</DialogTitle><DialogDescription>Start empty, or from one of your templates.</DialogDescription></DialogHeader>
      <div className="grid gap-2">
        <Button type="button" variant="outline" onClick={() => start([])}>Empty checklist</Button>
        {templates.map(template => <Button key={template.id} type="button" variant="outline" className="justify-between" onClick={() => start(fromTemplate(template))}>
          <span className="min-w-0 truncate">{template.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{template.items.filter(i => i.kind !== 'heading').length} items</span>
        </Button>)}
      </div>
    </DialogContent></Dialog>
  </div>;

  // The host's list, with who has got the "anyone can tick it" items; or the shared items a guest sees.
  const list: Shown[] | null = canEdit
    ? (items ?? []).map(item => { const seen = byId.get(item.id); return item.contribute && seen ? { ...item, done: seen.done, takers: seen.takers, mine: seen.mine } : item; })
    : shared;
  const tasks = (list ?? []).filter(item => item.kind !== 'heading');
  if (!list || (!canEdit && !tasks.length)) return null;
  const done = tasks.filter(item => item.done).length;

  const share = async () => {
    setNotice(''); setError('');
    const result = await shareOrCopy(`${title} checklist`, checklistShareText(title, list, link), link).catch(() => 'cancelled' as const);
    if (result === 'copied') setNotice('Checklist copied. Paste it anywhere.');
  };
  const saveTemplate = async (name: string) => {
    setNaming(false);
    if (templates.length >= TEMPLATES_MAX) { setError(`You can keep up to ${TEMPLATES_MAX} templates. Delete one in MD's Settings first.`); return; }
    const template: ChecklistTemplate = { id: newChecklistId(), name: name.trim().slice(0, 40) || title, items: toTemplateItems(list) };
    await update({ ...settings, checklistTemplates: [...templates, template] });
    setNotice(`Saved as the template "${template.name}".`);
  };

  const body = <>
    {canEdit
      ? <HostItems items={items ?? []} shown={list} newShared={newShared} onChange={next => void save(next)} onMark={mark} />
      : <GuestItems items={shared ?? []} onMark={mark} />}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {notice && <p role="status" className="text-small text-muted-foreground">{notice}</p>}
    <div className="flex flex-wrap gap-1">
      <Button type="button" variant="ghost" size="sm" onClick={() => void share()}><Share2 aria-hidden="true" />Share checklist</Button>
      {owner && <Button type="button" variant="ghost" size="sm" onClick={() => setNaming(true)}><BookmarkPlus aria-hidden="true" />{canEdit ? 'Save as template' : 'Save as my template'}</Button>}
      {canEdit && <Button type="button" variant="ghost" size="sm" className="text-destructive-text" onClick={() => setRemoving(true)}><Trash2 aria-hidden="true" />Remove checklist</Button>}
    </div>
  </>;
  return <>
    {view === 'page' ? <section className="mt-4 grid gap-3 rounded-lg border border-border bg-card p-5" aria-labelledby="checklist-heading">
      <h2 id="checklist-heading" className="flex items-baseline justify-between gap-3 text-subheading text-foreground">Checklist <span className="text-small font-normal tabular-nums text-muted-foreground">{done} of {tasks.length} done</span></h2>
      {body}
    </section> : <>
      <Button type="button" variant="outline" className="mt-4 w-full" onClick={() => setOpen(true)}><ListChecks aria-hidden="true" />View checklist <span className="tabular-nums text-muted-foreground">{done}/{tasks.length}</span></Button>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent>
        <DialogHeader><DialogTitle>Checklist</DialogTitle><DialogDescription className="tabular-nums">{done} of {tasks.length} done</DialogDescription></DialogHeader>
        <div className="grid min-w-0 gap-3">{body}</div>
      </DialogContent></Dialog>
    </>}
    <ConfirmDialog open={removing} onOpenChange={setRemoving} title="Remove this checklist?" body="Every item on it is deleted, for everyone who can see this event."
      confirm="Remove checklist" onConfirm={async () => { setOpen(false); await save(null); }} />
    <TemplateName open={naming} onOpenChange={setNaming} first={title} onSave={name => void saveTemplate(name)} />
  </>;
}

function TemplateName({ open, onOpenChange, first, onSave }: { open: boolean; onOpenChange: (open: boolean) => void; first: string; onSave: (name: string) => void }) {
  const [name, setName] = useState(first);
  return <Dialog open={open} onOpenChange={next => { if (next) setName(first); onOpenChange(next); }}><DialogContent>
    <DialogHeader><DialogTitle>Save as a template</DialogTitle><DialogDescription>Pick it next time you add a checklist. Ticks aren't kept.</DialogDescription></DialogHeader>
    <label htmlFor="template-name" className="text-label">Template name</label>
    <Input id="template-name" maxLength={40} value={name} onChange={event => setName(event.target.value)} />
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="button" disabled={!name.trim()} onClick={() => onSave(name)}>Save template</Button>
    </div>
  </DialogContent></Dialog>;
}

/** Who has got it, and the notes people shared, under an item. */
function Takers({ item }: { item: Shown }) {
  if (!('takers' in item)) return null;
  const got = item.takers.filter(taker => taker.contributed);
  const notes = item.takers.filter(taker => taker.note);
  return <>
    {got.length > 0 && <span className="block break-words text-small text-muted-foreground">Got it: {got.map(taker => taker.mine ? 'you' : taker.name).join(', ')}</span>}
    {notes.map((taker, i) => <span key={i} className="block break-words text-small text-muted-foreground">{taker.mine ? 'You' : taker.name}: {taker.note}</span>)}
  </>;
}

function HostItems({ items, shown, newShared, onChange, onMark }: {
  items: ChecklistItem[]; shown: Shown[]; newShared: boolean; onChange: (items: ChecklistItem[]) => void; onMark?: Mark;
}) {
  const [text, setText] = useState('');
  const [details, setDetails] = useState<string | null>(null);
  // While dragging, the order is kept here and saved once, when it's let go.
  const [dragged, setDragged] = useState<string[] | null>(null);
  const rows = dragged ? dragged.map(id => shown.find(item => item.id === id)).filter((item): item is Shown => !!item) : shown;
  const change = (id: string, patch: Partial<ChecklistItem>) => onChange(items.map(item => item.id === id ? { ...item, ...patch } : item));
  const move = (index: number, by: number) => {
    const next = [...items];
    if (!next[index + by]) return;
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  const add = (heading = false) => {
    const value = text.trim();
    if (!value || items.length >= CHECKLIST_MAX) return;
    onChange([...items, { id: newChecklistId(), text: value, done: false, ...(heading ? { kind: 'heading' as const } : {}), ...(newShared ? {} : { shared: false }) }]);
    setText('');
  };
  const open = shown.find(item => item.id === details);
  return <>
    {!items.length && <p className="text-small text-muted-foreground">Nothing on the list yet.</p>}
    <Reorder.Group as="ul" axis="y" values={rows.map(item => item.id)} onReorder={setDragged} className="grid min-w-0 gap-1" aria-label="Checklist items">
      {rows.map((item, index) => <HostRow key={item.id} item={item} index={index} total={items.length} onMark={onMark}
        onChange={patch => change(item.id, patch)} onMove={by => move(index, by)} onOptions={() => setDetails(item.id)}
        onDrop={() => {
          if (dragged) onChange(rows.map(row => items.find(other => other.id === row.id)).filter((other): other is ChecklistItem => !!other));
          setDragged(null);
        }} />)}
    </Reorder.Group>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
      <Input aria-label="New checklist item" placeholder="Add an item or heading" maxLength={CHECKLIST_TEXT_MAX} value={text} enterKeyHint="done" onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
      <Button type="button" size="icon" variant="outline" aria-label="Add item" disabled={!text.trim() || items.length >= CHECKLIST_MAX} onClick={() => add()}><Plus aria-hidden="true" /></Button>
      <Button type="button" size="icon" variant="outline" aria-label="Add as a heading" disabled={!text.trim() || items.length >= CHECKLIST_MAX} onClick={() => add(true)}><Heading aria-hidden="true" /></Button>
    </div>
    {open && <ItemOptions item={open} onOpenChange={on => { if (!on) setDetails(null); }} onChange={patch => change(open.id, patch)}
      onRemove={() => { setDetails(null); onChange(items.filter(other => other.id !== open.id)); }} onMark={onMark} />}
  </>;
}

function HostRow({ item, index, total, onChange, onMove, onOptions, onDrop, onMark }: {
  item: Shown; index: number; total: number;
  onChange: (patch: Partial<ChecklistItem>) => void; onMove: (by: number) => void; onOptions: () => void; onDrop: () => void; onMark?: Mark;
}) {
  const controls = useDragControls();
  // Tap the text to edit it. Saved when they finish typing; emptied, it goes back to what it was.
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);
  const heading = item.kind === 'heading';
  const mine = 'mine' in item ? item.mine : null;
  // "Anyone can tick it": the host's tick says they've got it, like a guest's.
  const byMark = !!item.contribute && !!onMark;
  const tick = (on: boolean) => { if (byMark) void onMark!(item.id, { done: on, note: mine?.note ?? null, noteShared: mine?.noteShared ?? false }); else onChange({ done: on }); };
  const ticked = byMark ? !!mine?.done : item.done;
  return <Reorder.Item value={item.id} dragListener={false} dragControls={controls} onDragEnd={onDrop} className="relative flex min-w-0 list-none items-start gap-2 bg-card">
    {heading ? <span className="w-4 shrink-0" aria-hidden="true" />
      : <Checkbox aria-label={`${item.text}, done`} checked={ticked} onCheckedChange={on => tick(on === true)} className="mt-3.5 shrink-0" />}
    <div className="min-w-0 flex-1">
      {editing ? <Input autoFocus aria-label={`Edit ${item.text}`} className="min-w-0" maxLength={CHECKLIST_TEXT_MAX} value={text} enterKeyHint="done"
        onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
        onBlur={() => { setEditing(false); const value = text.trim(); if (value && value !== item.text) onChange({ text: value }); }} />
        : <button type="button" aria-label={`Edit ${item.text}`} onClick={() => { setText(item.text); setEditing(true); }}
          className={`min-h-11 w-full min-w-0 break-words rounded-sm py-2 text-left ${heading ? 'text-label text-muted-foreground' : 'text-body'} ${item.done ? 'text-muted-foreground line-through' : ''}`}>{item.text}</button>}
      <Takers item={item} />
    </div>
    <span className="flex shrink-0 items-center">
      {item.shared === false && <EyeOff size={16} className="mx-1 text-muted-foreground" aria-label="Only you and co-hosts see it" role="img" />}
      {item.contribute && <HandHelping size={16} className="mx-1 text-muted-foreground" aria-label="Anyone can tick it" role="img" />}
      <button type="button" className="btn-ghost size-11 p-0 text-muted-foreground" aria-label={`Options for ${item.text}`} onClick={onOptions}><MoreHorizontal size={18} aria-hidden="true" /></button>
      <button type="button" className="btn-ghost h-11 w-8 touch-none p-0 text-muted-foreground" style={{ touchAction: 'none' }} onPointerDown={event => controls.start(event)}
        onKeyDown={event => { const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0; if (by) { event.preventDefault(); onMove(by); } }}
        aria-label={`Reorder ${item.text}, item ${index + 1} of ${total}. Drag, or use the arrow keys.`}><GripVertical size={18} aria-hidden="true" /></button>
    </span>
  </Reorder.Item>;
}

/** The host's options for one item: who sees it, whether anyone can tick it, their own note, remove. */
function ItemOptions({ item, onOpenChange, onChange, onRemove, onMark }: {
  item: Shown; onOpenChange: (open: boolean) => void; onChange: (patch: Partial<ChecklistItem>) => void; onRemove: () => void; onMark?: Mark;
}) {
  const heading = item.kind === 'heading';
  return <Dialog open onOpenChange={onOpenChange}><DialogContent>
    <DialogHeader><DialogTitle className="break-words">{item.text}</DialogTitle><DialogDescription>{heading ? 'A heading' : 'A checklist item'}</DialogDescription></DialogHeader>
    <div className="grid gap-4">
      <SwitchRow id="item-shared" label="Guests can see it" help="Off: only you and co-hosts see it." checked={item.shared !== false}
        onChange={on => onChange({ shared: on ? undefined : false })} />
      {!heading && <SwitchRow id="item-contribute" label="Anyone can tick it" help="Someone ticks it to say they've got it, and it shows ticked for everyone, with their name. Stops double-ups."
        checked={!!item.contribute} onChange={on => onChange({ contribute: on ? true : undefined })} />}
      {!heading && item.shared !== false && onMark && <NoteEditor item={item} onMark={onMark} />}
      <Button type="button" variant="ghost" className="justify-self-start text-destructive-text" onClick={onRemove}><Trash2 aria-hidden="true" />Remove {heading ? 'heading' : 'item'}</Button>
    </div>
  </DialogContent></Dialog>;
}

function SwitchRow({ id, label, help, checked, onChange }: { id: string; label: string; help: string; checked: boolean; onChange: (on: boolean) => void }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
    <div className="min-w-0"><label htmlFor={id} className="text-label">{label}</label><p id={`${id}-help`} className="text-small text-muted-foreground">{help}</p></div>
    <Switch id={id} aria-describedby={`${id}-help`} className="shrink-0" checked={checked} onCheckedChange={onChange} />
  </div>;
}

/** Your note on an item, shared with others or kept to yourself. */
function NoteEditor({ item, onMark }: { item: Shown; onMark: Mark }) {
  const mine = 'mine' in item ? item.mine : null;
  const [note, setNote] = useState(mine?.note ?? '');
  const [noteShared, setNoteShared] = useState(mine?.noteShared ?? true);
  const [saved, setSaved] = useState(false);
  return <div className="grid gap-2">
    <label htmlFor={`note-${item.id}`} className="text-label">Your note</label>
    <Textarea id={`note-${item.id}`} maxLength={NOTE_MAX} rows={3} placeholder="e.g. I'll bring the big one" value={note} onChange={event => { setNote(event.target.value); setSaved(false); }} />
    <label className="flex min-h-11 items-center gap-2 text-small"><Checkbox checked={noteShared} onCheckedChange={on => { setNoteShared(on === true); setSaved(false); }} />Share my note with others</label>
    <div className="flex items-center gap-3">
      <Button type="button" variant="outline" size="sm" onClick={async () => { await onMark(item.id, { done: !!mine?.done, note: note.trim() || null, noteShared }); setSaved(true); }}>Save note</Button>
      {saved && <span role="status" className="text-small text-muted-foreground">Saved</span>}
    </div>
  </div>;
}

/** A guest's view: the shared items. Tick one for yourself, or tick an "anyone can tick it" one to say you've got it. */
function GuestItems({ items, onMark }: { items: SharedChecklistItem[]; onMark?: Mark }) {
  const [details, setDetails] = useState<string | null>(null);
  const open = items.find(item => item.id === details);
  return <>
    <ul className="grid min-w-0 gap-1" aria-label="Checklist items">
      {items.map(item => item.kind === 'heading'
        ? <li key={item.id} className="break-words pt-2 text-label text-muted-foreground">{item.text}</li>
        : <li key={item.id} className="flex min-w-0 items-start gap-2">
          <Checkbox aria-label={`${item.text}, done`} checked={item.contribute ? !!item.mine?.done : item.done} disabled={!onMark} className="mt-3.5 shrink-0"
            onCheckedChange={on => void onMark?.(item.id, { done: on === true, note: item.mine?.note ?? null, noteShared: item.mine?.noteShared ?? false })} />
          <button type="button" className="min-h-11 min-w-0 flex-1 rounded-sm py-2 text-left" aria-label={`${item.text}: details and notes`} onClick={() => setDetails(item.id)}>
            <span className={`block break-words text-body ${item.done ? 'text-muted-foreground line-through' : ''}`}>{item.text}</span>
            <Takers item={item} />
          </button>
          {item.contribute && <HandHelping size={16} className="mt-3.5 shrink-0 text-muted-foreground" aria-label="Anyone can tick it" role="img" />}
        </li>)}
    </ul>
    {!onMark && <p className="text-small text-muted-foreground">Sign in to tick items and add notes.</p>}
    {open && <Dialog open onOpenChange={on => { if (!on) setDetails(null); }}><DialogContent>
      <DialogHeader><DialogTitle className="break-words">{open.text}</DialogTitle>
        <DialogDescription>{open.contribute ? "Tick it to say you've got it. Everyone sees it ticked, with your name." : 'Your tick is just for you.'}</DialogDescription></DialogHeader>
      <div className="grid gap-3">
        {open.takers.length ? <div className="grid gap-1"><p className="text-label">From everyone</p><Takers item={open} /></div>
          : <p className="text-small text-muted-foreground">{open.contribute ? 'Nobody has got it yet.' : 'No shared notes yet.'}</p>}
        {onMark && <NoteEditor item={open} onMark={onMark} />}
      </div>
    </DialogContent></Dialog>}
  </>;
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
