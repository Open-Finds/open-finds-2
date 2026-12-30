import { useState, type ReactNode } from 'react';
import { LoginPage } from '../pages/Login';
import { BrandLogo } from './BrandLogo';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { appLink, dismissAppOffer, markAppTried, offersApp, shouldOfferApp } from '../lib/openInApp';

/**
 * An event link opened without an account, e.g. in Messenger's own browser (founder, 20 Dec:
 * "I'm stuck on that page"). A slim bar on top: the logo goes to the home page, Sign in opens
 * the full app on this same event.
 */
export function GuestEventBar({ children }: { children: ReactNode }) {
  const [signingIn, setSigningIn] = useState(false);
  // After signing in, the app shows this same event with the menu.
  if (signingIn) return <LoginPage onBack={() => setSigningIn(false)} />;
  return <>
    <header className="sticky top-0 z-30 border-b border-border bg-background pt-[env(safe-area-inset-top,0px)]">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-1.5">
        <a href="#/" aria-label="The Unsaved home page" className="flex min-h-11 items-center"><BrandLogo size={32} withName={false} /></a>
        <button type="button" className="btn-outline btn-sm" onClick={() => setSigningIn(true)}>Sign in</button>
      </div>
    </header>
    {children}
  </>;
}

/**
 * On an Android phone's browser: a window offering to open the event, or the venue (`place`, its path in the app), in the app, like TikTok's.
 * "Not now" hides it on this phone. Without the app installed, the tap comes back to this page.
 */
export function OpenInAppPrompt({ planId, place, show = offersApp() }: { planId?: string; place?: string; show?: boolean }) {
  const [open, setOpen] = useState(() => show && shouldOfferApp());
  if (!open) return null;
  const notNow = () => { dismissAppOffer(); setOpen(false); };
  return <Dialog open onOpenChange={(o) => { if (!o) notNow(); }}>
    <DialogContent className="max-w-sm text-center">
      <DialogHeader className="items-center pr-0 text-center">
        <BrandLogo size={56} withName={false} />
        <DialogTitle className="mt-2 text-heading">Open in The Unsaved?</DialogTitle>
        <DialogDescription className="text-body text-muted-foreground">See this {place ? 'place' : 'event'} in the app, where you're signed in.</DialogDescription>
      </DialogHeader>
      <a className="btn-primary mt-2 w-full" href={appLink(place ? place.replace(/^\//, '') : `e/${planId}`, window.location.href)}
        onClick={() => { markAppTried(); setOpen(false); }}>Open in app</a>
      <button type="button" className="btn-ghost w-full" onClick={notNow}>Not now</button>
    </DialogContent>
  </Dialog>;
}
