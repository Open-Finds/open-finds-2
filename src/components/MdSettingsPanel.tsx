import { useRef, useState } from 'react';
import { ChevronRight, Code2, Download, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import { Checkbox } from './ui/checkbox';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { useAuth } from '../context/AuthContext';
import { sendRecommendationMessage } from '../lib/aiSave';
import {
  DEFAULT_LAYOUT, LAYOUT_TOKENS, MD_FEATURES, QUICK_ACTIONS, exportSettings, importSettings, isOn, renderLayout, useMdSettings,
  type MdFeatureKey, type MdSettings, type QuickShareLayout,
} from '../lib/mdSettings';

const sample = { message: 'anyone want to go?', name: 'Sydney Camera Market', address: '200 Stanmore Rd, Stanmore NSW 2048', link: 'https://www.instagram.com/p/example/' };
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()));

/** Settings → Advanced settings → Developer options → MD's Settings (michael-apk only). */
export function AdvancedSettings() {
  const [open, setOpen] = useState(false);
  return <section className="mb-6 rounded-lg border border-border bg-card p-5">
    <h2 className="mb-3 flex items-center gap-2 text-caption text-muted-foreground"><Code2 size={13} /> Advanced settings</h2>
    <details>
      <summary className="min-h-11 cursor-pointer py-2 text-label">Developer options</summary>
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
    {categories.map(category => <fieldset key={category} className="grid gap-3">
      <legend className="mb-2 text-caption text-muted-foreground">{category}</legend>
      {MD_FEATURES.filter(feature => feature.category === category).map(feature => {
        const id = `md-${feature.key}`;
        return <div key={feature.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <label htmlFor={id} className="text-label">{feature.label}</label>
            <p id={`${id}-help`} className="text-small text-muted-foreground">{feature.description}</p>
          </div>
          <Switch id={id} aria-describedby={`${id}-help`} className="shrink-0" checked={isOn(settings, feature.key)} onCheckedChange={on => toggle(feature.key, on)} />
          {feature.key === 'customQuickButton' && isOn(settings, 'customQuickButton') && <fieldset className="col-span-2 grid gap-2 rounded-md border border-border p-3">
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
        </div>;
      })}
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
