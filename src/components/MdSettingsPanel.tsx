import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, Code2, Download, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import { Checkbox } from './ui/checkbox';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';
import { ChecklistPreview } from './MdChecklist';
import { useAuth } from '../context/AuthContext';
import { sendRecommendationMessage } from '../lib/aiSave';
import {
  DEFAULT_LAYOUT, LAYOUT_TOKENS, MD_FEATURES, NAV_NAME_MAX, NAV_PAGES, QUICK_ACTIONS, exportSettings, importSettings, renderLayout, useMdSettings,
  type MdFeatureKey, type MdSettings, type NavItem, type QuickShareLayout,
} from '../lib/mdSettings';

const sample = { message: 'anyone want to go?', name: 'Sydney Camera Market', address: '200 Stanmore Rd, Stanmore NSW 2048', link: 'https://www.instagram.com/p/example/' };
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()));

/** Settings → Advanced settings → Developer options → MD's Settings (michael-apk only). */
export function AdvancedSettings({ goTo, onWent }: {
  /** From Search settings (tracker 23): opens MD's Settings at this control. */
  goTo?: string | null; onWent?: () => void;
} = {}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!goTo) return;
    setOpen(true);
    const timer = window.setTimeout(() => {
      const control = document.getElementById(goTo);
      control?.scrollIntoView?.({ block: 'center' });
      control?.focus({ preventScroll: true });
      onWent?.();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [goTo, onWent]);
  return <section className="mb-6 rounded-lg border border-border bg-card p-5">
    <h2 className="mb-3 flex items-center gap-2 text-caption text-muted-foreground"><Code2 size={13} /> Advanced settings</h2>
    <details>
      <summary className="min-h-11 cursor-pointer py-2 text-label"><span className="look-heading">Developer options</span></summary>
      <button type="button" onClick={() => setOpen(true)}
        className="mt-2 flex min-h-11 w-full items-center justify-between rounded-md border border-input bg-background px-4 py-3 text-sm font-medium text-foreground hover:bg-muted">
        <span>MD's Settings</span><ChevronRight size={18} aria-hidden="true" />
      </button>
    </details>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>MD's Settings</DialogTitle>
        <DialogDescription>Michael's features. All off by default. Each one is saved to your account.</DialogDescription>
        <MdSettingsPanel />
      </DialogContent>
    </Dialog>
  </section>;
}

export function MdSettingsPanel() {
  const { session } = useAuth();
  const owner = session?.user.id;
  const { settings, update, error } = useMdSettings(owner);
  const [notice, setNotice] = useState('');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  if (!owner) return <p className="text-small text-muted-foreground">Sign in to use MD's Settings.</p>;

  const toggle = (key: MdFeatureKey, on: boolean) => void update({ ...settings, features: { ...settings.features, [key]: on } });
  const setLayouts = (layouts: QuickShareLayout[]) => void update({ ...settings, layouts });
  const categories = [...new Set(MD_FEATURES.map(feature => feature.category))];

  const doExport = async () => {
    const text = exportSettings(settings);
    setNotice('');
    try {
      const result = await sendRecommendationMessage(text);
      if (result === 'copied') setNotice('Copied. Paste it somewhere safe to restore later.');
    } catch {
      try { await navigator.clipboard.writeText(text); setNotice('Copied. Paste it somewhere safe to restore later.'); }
      catch { setNotice("Couldn't export. Try again."); }
    }
  };

  const restore = (text: string) => {
    try {
      const next: MdSettings = importSettings(text);
      void update(next);
      setImportText('');
      setImporting(false);
      setNotice('Settings restored.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Couldn't restore those settings.");
    }
  };

  return <div className="grid gap-5">
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-lg border border-border p-3">
      <div className="min-w-0">
        <label htmlFor="md-master" className="text-label">All of MD's Settings</label>
        <p id="md-master-help" className="text-small text-muted-foreground">{settings.paused
          ? 'Off: the app works as normal. Your choices below are kept and come back when you turn this on.'
          : 'Turn off to use the app as normal. Your choices below are kept.'}</p>
      </div>
      <Switch id="md-master" aria-describedby="md-master-help" className="shrink-0" checked={!settings.paused} onCheckedChange={on => void update({ ...settings, paused: !on })} />
    </div>
    {categories.map(category => <fieldset key={category} className="grid gap-3">
      <legend className="mb-2 text-caption text-muted-foreground">{category}</legend>
      {MD_FEATURES.filter(feature => feature.category === category).map(feature => {
        const id = `md-${feature.key}`;
        return <div key={feature.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <label htmlFor={id} className="text-label">{feature.label}</label>
            <p id={`${id}-help`} className="text-small text-muted-foreground">{feature.description}</p>
          </div>
          <Switch id={id} aria-describedby={`${id}-help`} className="shrink-0" disabled={settings.paused} checked={!!settings.features[feature.key]} onCheckedChange={on => toggle(feature.key, on)} />
          {feature.key === 'customQuickButton' && settings.features.customQuickButton && <fieldset className="col-span-2 grid gap-2 rounded-md border border-border p-3">
            <legend className="px-1 text-label">The middle button opens</legend>
            {QUICK_ACTIONS.map(action => {
              const boxId = `md-quick-${action.id}`;
              const ticked = settings.quickButton.includes(action.id);
              return <label key={action.id} htmlFor={boxId} className="flex min-h-11 items-center gap-3 text-body">
                <Checkbox id={boxId} checked={ticked} onCheckedChange={on => void update({ ...settings,
                  quickButton: on === true ? [...settings.quickButton, action.id] : settings.quickButton.filter(item => item !== action.id) })} />
                {action.label}
              </label>;
            })}
            {!settings.quickButton.length && <p className="text-small text-muted-foreground">Nothing ticked: it stays Quick Find.</p>}
          </fieldset>}
          {feature.key === 'eventChecklist' && settings.features.eventChecklist && <div className="col-span-2 grid gap-2 rounded-md border border-border p-3">
            <p className="text-label">Show the checklist</p>
            <SegmentedControl ariaLabel="Show the checklist" className="w-full [&>button]:px-2" value={settings.checklistView} onChange={checklistView => void update({ ...settings, checklistView })}
              options={[{ value: 'popup', label: 'In a pop-up' }, { value: 'page', label: 'On the event' }]} />
            <ChecklistPreview view={settings.checklistView} />
          </div>}
          {feature.key === 'planPrivacy' && settings.features.planPrivacy && <div className="col-span-2 grid gap-2 rounded-md border border-border p-3">
            <p className="text-label">New plans start</p>
            <SegmentedControl ariaLabel="New plans start" className="w-full [&>button]:px-2" value={settings.planPrivacy} onChange={planPrivacy => void update({ ...settings, planPrivacy })}
              options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private' }, { value: 'ask', label: 'Ask me' }]} />
            <p className="text-small text-muted-foreground">{settings.planPrivacy === 'ask' ? 'Create plan asks public or private each time.' : settings.planPrivacy === 'private' ? 'Only people you invite, or give the password to, can see new plans.' : 'Anyone with the link can see new plans. Plans at your own place still start private.'}</p>
          </div>}
          {feature.key === 'updateNotices' && settings.features.updateNotices && settings.seenUpdates.length > 0 &&
            <Button variant="outline" size="sm" className="col-span-2" onClick={() => void update({ ...settings, seenUpdates: [] })}>Show them all again</Button>}
        </div>;
      })}
      {category === 'Menu' && (settings.features.customNav || settings.features.sideMenu) &&
        <MenuEditor items={settings.nav} bottom={!!settings.features.customNav} side={!!settings.features.sideMenu} onChange={nav => void update({ ...settings, nav })} />}
    </fieldset>)}

    <LayoutEditor layouts={settings.layouts} onChange={setLayouts} />

    <fieldset className="grid gap-2">
      <legend className="mb-2 text-caption text-muted-foreground">Back up</legend>
      <p className="text-small text-muted-foreground">Export your toggles and layouts, then restore them on staging or production.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => void doExport()}><Download aria-hidden="true" />Export</Button>
        <Button variant="outline" onClick={() => setImporting(value => !value)}><Upload aria-hidden="true" />Restore</Button>
      </div>
      {importing && <div className="grid gap-2">
        <label htmlFor="md-import" className="text-label">Paste an export</label>
        <Textarea id="md-import" rows={4} value={importText} onChange={event => setImportText(event.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => file.current?.click()}>Choose file</Button>
          <Button disabled={!importText.trim()} onClick={() => restore(importText)}>Restore</Button>
        </div>
        <input ref={file} type="file" accept="application/json,text/plain,.json,.txt" hidden onChange={event => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (picked) void picked.text().then(restore).catch(() => setNotice("Couldn't read that file."));
        }} />
      </div>}
      {notice && <p role="status" className="text-small text-muted-foreground">{notice}</p>}
    </fieldset>
  </div>;
}

/** Tracker 15: which pages each menu shows, their order and their names. One list for both menus. */
function MenuEditor({ items, bottom, side, onChange }: { items: NavItem[]; bottom: boolean; side: boolean; onChange: (items: NavItem[]) => void }) {
  const change = (id: string, patch: Partial<NavItem>) => onChange(items.map(item => item.id === id ? { ...item, ...patch } : item));
  const move = (index: number, by: number) => {
    const next = [...items];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  return <div className="grid gap-2">
    {items.map((item, index) => {
      const usual = NAV_PAGES.find(page => page.id === item.id)!.label;
      return <div key={item.id} className="grid gap-2 rounded-md border border-border p-3" role="group" aria-label={usual}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <label className="grid min-w-0 gap-1 text-label" htmlFor={`md-nav-${item.id}`}>{usual}
            <MenuName key={item.label} id={`md-nav-${item.id}`} usual={usual} value={item.label} onSave={label => change(item.id, { label })} />
          </label>
          <span className="flex shrink-0">
            <Button size="icon" variant="ghost" aria-label={`Move ${usual} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></Button>
            <Button size="icon" variant="ghost" aria-label={`Move ${usual} down`} disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></Button>
          </span>
        </div>
        <div className="flex flex-wrap gap-x-6">
          {bottom && <label className="flex min-h-11 items-center gap-3 text-body"><Checkbox aria-label={`${usual} in the bottom menu`} checked={item.bottom} onCheckedChange={on => change(item.id, { bottom: on === true })} />Bottom menu</label>}
          {side && <label className="flex min-h-11 items-center gap-3 text-body"><Checkbox aria-label={`${usual} in the side menu`} checked={item.side} onCheckedChange={on => change(item.id, { side: on === true })} />Side menu</label>}
        </div>
      </div>;
    })}
    <p className="text-small text-muted-foreground">If nothing is ticked, the usual menu stays. The gear at the top of the page still opens Settings.</p>
  </div>;
}

/** Saved when they finish typing, not on every letter. */
function MenuName({ id, usual, value, onSave }: { id: string; usual: string; value: string; onSave: (value: string) => void }) {
  const [text, setText] = useState(value);
  return <Input id={id} maxLength={NAV_NAME_MAX} placeholder={usual} value={text} enterKeyHint="done" onChange={event => setText(event.target.value)}
    onBlur={() => { if (text.trim() !== value) onSave(text.trim()); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}

function LayoutEditor({ layouts, onChange }: { layouts: QuickShareLayout[]; onChange: (layouts: QuickShareLayout[]) => void }) {
  const [editing, setEditing] = useState<QuickShareLayout>();
  const save = () => {
    if (!editing) return;
    const exists = layouts.some(layout => layout.id === editing.id);
    onChange(exists ? layouts.map(layout => layout.id === editing.id ? editing : layout) : [...layouts, editing]);
    setEditing(undefined);
  };
  return <fieldset className="grid gap-2">
    <legend className="mb-2 text-caption text-muted-foreground">Quick Share layouts</legend>
    <p className="text-small text-muted-foreground">Used by Advanced Quick Share. The default is always first. Tokens: {LAYOUT_TOKENS.join(' ')}</p>
    {[DEFAULT_LAYOUT, ...layouts].map(layout => <div key={layout.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border p-3">
      <span className="min-w-0 truncate text-label">{layout.name}</span>
      {layout.id === DEFAULT_LAYOUT.id ? <span className="text-small text-muted-foreground">Default</span>
        : <span className="flex shrink-0 gap-1">
          <Button size="sm" variant="ghost" onClick={() => setEditing(layout)}>Edit</Button>
          <Button size="icon" variant="ghost" aria-label={`Delete ${layout.name}`} onClick={() => onChange(layouts.filter(item => item.id !== layout.id))}><Trash2 aria-hidden="true" /></Button>
        </span>}
    </div>)}
    {editing ? <div className="grid gap-2 rounded-md border border-border p-3">
      <label htmlFor="md-layout-name" className="text-label">Name</label>
      <Input id="md-layout-name" maxLength={40} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} />
      <label htmlFor="md-layout-template" className="text-label">Layout</label>
      <Textarea id="md-layout-template" rows={7} maxLength={1000} value={editing.template} onChange={event => setEditing({ ...editing, template: event.target.value })} />
      <p className="text-label">Preview</p>
      <pre className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-small">{renderLayout(editing.template, sample)}</pre>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={() => setEditing(undefined)}>Cancel</Button>
        <Button disabled={!editing.name.trim() || !editing.template.trim()} onClick={save}>Save layout</Button>
      </div>
    </div> : <Button variant="outline" disabled={layouts.length >= 20}
      onClick={() => setEditing({ id: newId(), name: `Layout ${layouts.length + 2}`, template: DEFAULT_LAYOUT.template })}>
      <Plus aria-hidden="true" />Add layout
    </Button>}
  </fieldset>;
}
