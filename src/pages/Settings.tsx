import { useState, useEffect } from 'react';
import { PageTitle } from '../components/PageTitle';
import { ChevronLeft, User, Mail, Lock, LogOut, Check, AtSign, HelpCircle, Utensils, Building2, Crown, ChevronRight, ShieldCheck, Coins, SunMoon } from 'lucide-react';
import { stagingSupabase } from '../lib/publicRecommendation.js';
import { signOut, upsertProfile, updateUserEmail, updateUserPassword, checkUsernameAvailable, resetOnboarding, updateDietaryPreferences, fetchMyCredits, isTeam, SUBSCRIPTION_PLANS, subscribeToPush } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/router';
import { ScrollHint } from '../components/ScrollHint';
import { ShareIntoApp } from '../components/ShareIntoApp';
import { AdvancedSettings } from '../components/MdSettingsPanel';
import { ThemeSwitch } from '../components/ThemeProvider';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';

const DIETARY_OPTIONS = [
  { key: 'vegetarian', label: 'Vegetarian' },
  { key: 'vegan', label: 'Vegan' },
  { key: 'gluten-free', label: 'Gluten-Free' },
  { key: 'halal', label: 'Halal' },
  { key: 'kosher', label: 'Kosher' },
  { key: 'dairy-free', label: 'Dairy-Free' },
  { key: 'nut-allergy', label: 'Nut Allergy' },
  { key: 'egg-free', label: 'Egg-Free' },
  { key: 'soy-allergy', label: 'Soy Allergy' },
  { key: 'shellfish-allergy', label: 'Shellfish Allergy' },
  { key: 'pescatarian', label: 'Pescatarian' },
];

export function SettingsPage({ onBack, onFriends }: { onBack: () => void; onFriends?: () => void }) {
  const [privacy, setPrivacy] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState('');
  const { session, displayName, username, refreshProfile, setOnboardingCompleted, dietaryPreferences, subscriptionTier, premiumUnlocked, profileLoaded, isVenuePartner, role } = useAuth();
  const currentEmail = session?.user.email ?? '';

  // Null until loaded, or if credits aren't available yet: the card stays hidden.
  const hideBilling = import.meta.env.VITE_SUPABASE_URL === stagingSupabase && (!profileLoaded || premiumUnlocked);
  const [credits, setCredits] = useState<number | null>(null);
  useEffect(() => {
    fetchMyCredits().then(setCredits, () => setCredits(null));
  }, []);

  const [dietarySelections, setDietarySelections] = useState<Set<string>>(new Set(dietaryPreferences));
  const [dietarySaving, setDietarySaving] = useState(false);
  const [dietarySaved, setDietarySaved] = useState(false);

  const [nameInput, setNameInput] = useState(displayName ?? '');
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);

  const [usernameInput, setUsernameInput] = useState(username ?? '');
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSaved, setUsernameSaved] = useState(false);

  const [emailInput, setEmailInput] = useState(currentEmail);
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSaved, setEmailSaved] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);

  useEffect(() => {
    setNameInput(displayName ?? '');
  }, [displayName]);

  useEffect(() => {
    setUsernameInput(username ?? '');
  }, [username]);

  useEffect(() => {
    setDietarySelections(new Set(dietaryPreferences));
  }, [dietaryPreferences]);

  const handleSaveName = async () => {
    if (!nameInput.trim()) {
      setNameError('Display name is required.');
      return;
    }
    setNameSaving(true);
    setNameError(null);
    try {
      await upsertProfile(nameInput.trim(), username ?? undefined);
      await refreshProfile();
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 2500);
    } catch (e) {
      setNameError(e instanceof Error ? e.message : 'Failed to save.');
    } finally {
      setNameSaving(false);
    }
  };

  const handleSaveUsername = async () => {
    const clean = usernameInput.trim().replace(/^@/, '').toLowerCase();
    if (!clean) {
      setUsernameError('Username is required.');
      return;
    }
    setUsernameSaving(true);
    setUsernameError(null);
    try {
      const available = await checkUsernameAvailable(clean);
      if (!available) {
        setUsernameError('That username is already taken.');
        setUsernameSaving(false);
        return;
      }
      await upsertProfile(displayName ?? 'User', clean);
      await refreshProfile();
      setUsernameSaved(true);
      setTimeout(() => setUsernameSaved(false), 2500);
    } catch (e) {
      setUsernameError(e instanceof Error ? e.message : 'Failed to save.');
    } finally {
      setUsernameSaving(false);
    }
  };

  const handleSaveEmail = async () => {
    if (!emailInput.trim()) {
      setEmailError('Email is required.');
      return;
    }
    setEmailSaving(true);
    setEmailError(null);
    try {
      await updateUserEmail(emailInput.trim());
      setEmailSaved(true);
      setTimeout(() => setEmailSaved(false), 8000);
    } catch (e) {
      setEmailError(e instanceof Error ? e.message : 'Failed to update email.');
    } finally {
      setEmailSaving(false);
    }
  };

  const handleSavePassword = async () => {
    if (passwordInput.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      return;
    }
    setPasswordSaving(true);
    setPasswordError(null);
    try {
      await updateUserPassword(passwordInput);
      setPasswordInput('');
      setPasswordSaved(true);
      setTimeout(() => setPasswordSaved(false), 2500);
    } catch (e) {
      setPasswordError(e instanceof Error ? e.message : 'Failed to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  // Signing out asks first: it's at the bottom of a long page, easy to hit by mistake.
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      // ignore — AuthContext will clear session anyway
    }
  };

  return (
    <div className="ux-page relative pt-20">
      <button
        onClick={onBack}
        aria-label="Back"
        className="absolute left-3 top-3 flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted active:scale-95"
      >
        <ChevronLeft size={28} strokeWidth={2.5} />
      </button>

      <div className="mx-auto w-full">
        <PageTitle>Settings</PageTitle>
        <p className="mt-1 mb-8 text-sm text-muted-foreground">{currentEmail}</p>

        {onFriends && <button type="button" onClick={onFriends} className="btn-outline mb-6">Friends and group collections</button>}

        {/* Appearance */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-caption text-muted-foreground">
            <SunMoon size={13} /> Appearance
          </h2>
          <ThemeSwitch />
          <p className="mt-3 text-small text-muted-foreground">System follows your phone or computer's light or dark setting.</p>
        </section>

        <section className="mb-6 space-y-3" aria-label="Privacy and permissions"><h2 className="text-caption text-muted-foreground">Your preferences</h2>
          <button className="ux-next flow-box w-full text-left" onClick={() => setPrivacy(true)}><ShieldCheck size={19} /><span className="flex-1 text-label">Privacy &amp; shared links</span><ChevronRight size={17} /></button>
          <button className="ux-next flow-box w-full text-left" onClick={async () => { try { const sub = await subscribeToPush(); setPermissionStatus(sub ? 'Browser notifications are enabled.' : 'Notifications are unavailable or permission was not granted. Check your browser settings.'); } catch { setPermissionStatus('Notifications could not be enabled. Your browser may require permission or an installed app.'); } }}><HelpCircle size={19} /><span className="flex-1 text-label">Enable browser notifications</span><ChevronRight size={17} /></button>
          <button className="ux-next flow-box w-full text-left" onClick={async () => { try { const permission = await navigator.permissions.query({ name: 'geolocation' }); setPermissionStatus(`Location permission: ${permission.state}. The planner asks only when you choose current location.`); } catch { setPermissionStatus('Location permissions are managed by your browser. The planner can always use a typed postcode.'); } }}><SunMoon size={19} /><span className="flex-1 text-label">Location permissions</span><ChevronRight size={17} /></button>
          {permissionStatus && <p role="status" className="text-small text-primary-text">{permissionStatus}</p>}
        </section>
        <Dialog open={privacy} onOpenChange={setPrivacy}><DialogContent><DialogHeader><DialogTitle>Privacy &amp; sharing</DialogTitle><DialogDescription>Choose carefully where you share your plans.</DialogDescription></DialogHeader><p className="text-small">Friends you accepted can see the places you save and visit, and ratings you share. You can make this private, or hide one place, on the Friends page. Your notes and saved links are never shown to friends there. Shared collections let their members view the venues shared there. Anyone holding an event link can see its details and RSVP; a guest display name never grants editing rights. Link expiry and revocation are not available yet.</p></DialogContent></Dialog>
        <details className="mb-6 flow-box border border-border bg-card p-4"><summary className="min-h-11 cursor-pointer text-label">Profile &amp; account <span className="block text-small font-normal text-muted-foreground">Name, username, dietary preferences, email and security</span></summary><div className="mt-5">
        {/* Display name */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-caption text-muted-foreground">
            <User size={13} /> Display Name
          </h2>
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Your display name"
            className="mb-3 w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          />
          {nameError && (
            <p className="mb-3 text-sm text-destructive-text">{nameError}</p>
          )}
          <button
            onClick={handleSaveName}
            disabled={nameSaving}
            className="btn-ai-soft w-full"
          >
            {nameSaved ? <><Check size={15} /> Saved!</> : nameSaving ? 'Saving...' : 'Save Name'}
          </button>
        </section>

        {/* Username */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-caption text-muted-foreground">
            <AtSign size={13} /> Username
          </h2>
          <div className="relative mb-3">
            <AtSign size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => {
                const clean = e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
                setUsernameInput(clean);
              }}
              placeholder="your_username"
              className="w-full rounded-md border border-input bg-card dark:bg-background py-3 pl-11 pr-4 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
            />
          </div>
          {usernameError && (
            <p className="mb-3 text-sm text-destructive-text">{usernameError}</p>
          )}
          <button
            onClick={handleSaveUsername}
            disabled={usernameSaving || !usernameInput.trim()}
            className="btn-ai-soft w-full"
          >
            {usernameSaved ? <><Check size={15} /> Saved!</> : usernameSaving ? 'Saving...' : 'Save Username'}
          </button>
          <p className="mt-2 text-xs text-muted-foreground">Friends can find you by searching this username.</p>
        </section>

        {/* Dietary Preferences */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-2 flex items-center gap-2 text-caption text-muted-foreground">
            <Utensils size={13} /> Dietary Preferences
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            We use these to filter AI venue recommendations so they always work for you.
          </p>
          <div className="mb-4 flex flex-wrap gap-2">
            {DIETARY_OPTIONS.map((opt) => {
              const selected = dietarySelections.has(opt.key);
              return (
                <button
                  key={opt.key}
                  onClick={() => {
                    setDietarySelections((prev) => {
                      const next = new Set(prev);
                      if (next.has(opt.key)) next.delete(opt.key);
                      else next.add(opt.key);
                      return next;
                    });
                    setDietarySaved(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-all duration-200 active:scale-95 ${
                    selected
                      ? 'border-transparent bg-ai-soft text-ai-soft-foreground'
                      : 'border-ai-soft-foreground/25 bg-card text-ai-soft-foreground hover:bg-ai-soft'
                  }`}
                >
                  {selected && <Check size={14} strokeWidth={3} />}
                  {opt.label}
                </button>
              );
            })}
          </div>
          <button
            onClick={async () => {
              setDietarySaving(true);
              try {
                await updateDietaryPreferences(Array.from(dietarySelections));
                await refreshProfile();
                setDietarySaved(true);
                setTimeout(() => setDietarySaved(false), 2500);
              } catch (e) {
                console.error('Failed to save dietary preferences', e);
              } finally {
                setDietarySaving(false);
              }
            }}
            disabled={dietarySaving}
            className="btn-ai-soft w-full"
          >
            {dietarySaved ? <><Check size={15} /> Saved!</> : dietarySaving ? 'Saving...' : 'Save Preferences'}
          </button>
        </section>

        {/* Email */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-caption text-muted-foreground">
            <Mail size={13} /> Email Address
          </h2>
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            autoComplete="email"
            className="mb-3 w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          />
          {emailError && (
            <p className="mb-3 text-sm text-destructive-text">{emailError}</p>
          )}
          {emailSaved && (
            <p className="mb-3 text-sm text-success">
              Check your new email for a confirmation link.
            </p>
          )}
          <button
            onClick={handleSaveEmail}
            disabled={emailSaving}
            className="btn-ai-soft w-full"
          >
            {emailSaving ? 'Saving...' : 'Save Email'}
          </button>
        </section>

        {/* Password */}
        <section className="mb-8 flow-box border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-caption text-muted-foreground">
            <Lock size={13} /> Change Password
          </h2>
          <input
            type="password"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="New password (min. 6 characters)"
            autoComplete="new-password"
            className="mb-3 w-full rounded-md border border-input bg-card dark:bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          />
          {passwordError && (
            <p className="mb-3 text-sm text-destructive-text">{passwordError}</p>
          )}
          <button
            onClick={handleSavePassword}
            disabled={passwordSaving}
            className="btn-ai-soft w-full"
          >
            {passwordSaved ? <><Check size={15} /> Updated!</> : passwordSaving ? 'Saving...' : 'Save Password'}
          </button>
        </section>

        </div></details>
        <section className="mb-6 flow-box border border-border bg-card p-4"><h2 className="text-caption text-muted-foreground">Support</h2><details className="mt-3"><summary className="min-h-11 cursor-pointer text-label">Help &amp; feedback</summary><p className="mt-2 text-small text-muted-foreground">Save places from links in Venues. Use Plan to combine saved places and Our Picks, then invite friends after confirming. If a service fails, keep your draft and retry. Feedback contact details have not been configured yet.</p></details><p className="mt-3 text-small text-muted-foreground">Terms &amp; privacy documents are not available yet.</p></section>
        {/* Credits: earned by reviewing sponsored venues */}
        {!hideBilling && credits != null && (
          <section className="mb-6 flow-box border border-border bg-card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-caption text-muted-foreground">
              <Coins size={13} /> Credits
            </h2>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Your credits</span>
              <span className="text-title text-foreground" aria-label={`${credits} credits`}>{credits}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Review a sponsored venue to earn 1 credit. When a free AI action reaches its daily allowance, spend a credit for one more. Credits never expire.
            </p>
          </section>
        )}

        {/* Subscription */}
        {!hideBilling && <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-3 flex items-center gap-2 text-caption text-muted-foreground">
            <Crown size={13} /> Subscription
          </h2>
          <div className="mb-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Current plan</span>
            <span className="text-sm font-bold text-foreground">
              {premiumUnlocked && subscriptionTier === 'free'
                ? 'Premium (free while testing)'
                : SUBSCRIPTION_PLANS[subscriptionTier].label}
            </span>
          </div>
          <button
            onClick={() => navigate('/subscription')}
            className="flex w-full items-center justify-between rounded-md border border-input bg-background px-4 py-3 text-sm font-medium text-foreground transition-all active:scale-[0.98] hover:bg-muted"
          >
            <span className="flex items-center gap-2"><Crown size={16} /> Manage Subscription</span>
            <ChevronRight size={18} />
          </button>
        </section>}

        {/* Venue Partner Portal */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-3 flex items-center gap-2 text-caption text-muted-foreground">
            <Building2 size={13} /> Venue Partner
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            {isVenuePartner ? 'Manage your venue promotion and billing.' : 'Are you a venue business? Promote your spot and pay only for confirmed visits.'}
          </p>
          <button
            onClick={() => navigate('/venue-portal')}
            className="flex w-full items-center justify-between rounded-md border border-input bg-background px-4 py-3 text-sm font-medium text-foreground transition-all active:scale-[0.98] hover:bg-muted"
          >
            <span className="flex items-center gap-2"><Building2 size={16} /> {isVenuePartner ? 'Venue Dashboard' : 'Become a Venue Partner'}</span>
            <ChevronRight size={18} />
          </button>
        </section>

        {/* Admin: the team's sponsored venues (workers see their own) */}
        {isTeam(role) && (
          <section className="mb-6 flow-box border border-border bg-card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-caption text-muted-foreground">
              <ShieldCheck size={13} /> Admin
            </h2>
            <p className="mb-4 text-sm text-muted-foreground">
              {role === 'admin'
                ? 'Sponsored venues, approvals, revenue, and your team and their commission.'
                : role === 'manager'
                  ? 'Sponsored venues, approvals, revenue and the team.'
                  : 'Submit sponsored venues, see how they\'re doing, and track your commission.'}
            </p>
            <button
              onClick={() => navigate('/admin')}
              className="flex w-full items-center justify-between rounded-md border border-input bg-background px-4 py-3 text-sm font-medium text-foreground transition-all active:scale-[0.98] hover:bg-muted"
            >
              <span className="flex items-center gap-2"><ShieldCheck size={16} /> Open Admin</span>
              <ChevronRight size={18} />
            </button>
          </section>
        )}

        <ShareIntoApp />

        <AdvancedSettings />

        {/* Replay onboarding */}
        <section className="mb-6 flow-box border border-border bg-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-caption text-muted-foreground">
            <HelpCircle size={13} /> How to Use
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">
            New here or need a refresher? Replay the quick walkthrough.
          </p>
          <button
            onClick={async () => {
              try {
                await resetOnboarding();
                setOnboardingCompleted(false);
              } catch { /* ignore */ }
            }}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-input bg-background py-3 text-sm font-medium text-foreground transition-all active:scale-[0.98] hover:bg-muted"
          >
            Replay Walkthrough
          </button>
        </section>

        {/* Logout */}
        <button
          onClick={() => setConfirmSignOut(true)}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-destructive-text/30 bg-destructive-soft py-3.5 text-base font-bold text-destructive-text transition-all active:scale-[0.98] hover:bg-destructive-soft"
        >
          <LogOut size={18} /> Sign Out
        </button>
        <Dialog open={confirmSignOut} onOpenChange={(open) => !signingOut && setConfirmSignOut(open)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-foreground">Sign out?</DialogTitle>
              <DialogDescription>You'll need your email and password, or Google, to sign back in.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setConfirmSignOut(false)} disabled={signingOut}>Cancel</Button>
              <Button variant="destructive" onClick={handleLogout} disabled={signingOut}>
                <LogOut /> {signingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <ScrollHint />
    </div>
  );
}
