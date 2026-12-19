import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Switch } from './ui/switch';
import { MdSettingsPanel } from './MdSettingsPanel';
import { MD_FEATURES, useMdSettings } from '../lib/mdSettings';
import { newSettings, type MdUpdate } from '../lib/mdUpdates';

/** "Remind me later" lasts until the app is opened again. */
let later = false;

/**
 * MD's Settings, tracker 38: the first time the app opens after an update with new MD features, a pop-up lists them,
 * each with its switch. It can open all of MD's Settings, wait until next time, or stop for these updates.
 */
export function MdNewSettings({ owner }: { owner?: string }) {
  const { settings, update } = useMdSettings(owner);
  // The list as it was when the pop-up opened, so switching one on doesn't make it jump away.
  const [shown, setShown] = useState<MdUpdate[] | null>(null);
  const [closed, setClosed] = useState(later);
  const [all, setAll] = useState(false);
  const pending = newSettings(settings);
  const list = shown ?? pending;
  if (!owner || closed || !list.length) return null;
  if (!shown) setShown(pending);

  const remindLater = () => { later = true; setClosed(true); };
  const dontShow = () => {
    setClosed(true);
    void update({ ...settings, popupSeen: [...new Set([...settings.popupSeen, ...list.map(item => item.id)])] });
  };
  const toggle = (item: MdUpdate, on: boolean) => void update({ ...settings, features: { ...settings.features, [item.feature]: on } });

  return <Dialog open onOpenChange={open => { if (!open) remindLater(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      {all ? <>
        <DialogHeader>
          <DialogTitle className="pr-8">MD's Settings</DialogTitle>
          <DialogDescription>Every MD feature. Each one is saved to your account.</DialogDescription>
        </DialogHeader>
        <Button type="button" variant="ghost" className="justify-start" onClick={() => setAll(false)}><ArrowLeft aria-hidden="true" />Back to the new ones</Button>
        <MdSettingsPanel />
      </> : <>
        <DialogHeader>
          <DialogTitle className="pr-8">New settings to try</DialogTitle>
          <DialogDescription>This update has new MD features. They stay off until you turn them on.</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {list.map(item => {
            const feature = MD_FEATURES.find(f => f.key === item.feature);
            const id = `md-new-${item.id}`;
            return <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-md border border-border p-3">
              <span className="min-w-0">
                <label htmlFor={id} className="block break-words text-label">{feature?.label ?? item.title}</label>
                {feature && <span id={`${id}-help`} className="mt-0.5 block text-small text-muted-foreground">{feature.description}</span>}
              </span>
              <Switch id={id} aria-describedby={feature ? `${id}-help` : undefined} className="shrink-0" disabled={settings.paused}
                checked={!!settings.features[item.feature]} onCheckedChange={on => toggle(item, on)} />
            </li>;
          })}
        </ul>
        {settings.paused && <p className="text-small text-muted-foreground">MD's Settings are switched off. Turn them on in See all settings.</p>}
        <Button type="button" variant="outline" onClick={() => setAll(true)}>See all MD's Settings</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" onClick={remindLater}>Remind me later</Button>
          <Button type="button" onClick={dontShow}>Close, don't show again</Button>
        </div>
      </>}
    </DialogContent>
  </Dialog>;
}
