import { displayTags, tagLabel } from '../lib/taxonomy';
import { UnconfirmedAddressMark } from './UnconfirmedAddressMark';
import { useRef, useState } from 'react';
import { MapPin, Pencil, Save, X, Plus, Tag, Folder, Check, Star, CheckCircle2, Trash2 } from 'lucide-react';
import {
  deleteSavedVenue,
  updateSavedVenue,
  updateSavedVenueCoords,
  type SavedVenue,
  type VenueType,
  type Collection,
} from '../lib/supabase';
import { geocodeAddress } from '../lib/apiKeys';
import { CategoryPicker } from './CategoryPicker';
import { CheckItOut } from './CheckItOut';
import { AddressInput } from './AddressInput';
import { VenueThumb } from './VenueThumb';
import { CATEGORY_EMOJI } from '../lib/taxonomy';
import { categoryOf, CATEGORY_LABELS } from '../lib/planner';

type Props = {
  onOpen?: () => void;
  venue: SavedVenue;
  isEditing: boolean;
  onEditStart: () => void;
  onEditEnd: () => void;
  onSaved: (updated: SavedVenue) => void;
  /** Called after the venue has been removed. Omit to hide the delete control. */
  onDeleted?: (id: string) => void;
  /** Someone else's venue in a shared collection: viewable, not editable. */
  readOnly?: boolean;
  selectable?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
  /** Holding the card down (about half a second) calls this: the Saved page starts choosing venues to plan with. */
  onLongPress?: () => void;
  /** Choosing venues: a tap anywhere on the card picks it, and the card's own controls are off. */
  selectOnly?: boolean;
  /** In a row or two columns: photo on top, never beside the text. */
  compact?: boolean;
  collections?: Collection[];
  venueCollectionIds?: string[];
  onToggleCollection?: (collectionId: string) => void;
  /**
   * Read-only cards only: copies this venue into the viewer's own venues. The
   * original stays in the group collection.
   */
  onSaveToMine?: () => Promise<void>;
  /** The viewer already has this venue in their own list. */
  savedToMine?: boolean;
};

export function SavedVenueCard({
  onOpen,
  venue,
  isEditing,
  onEditStart,
  onEditEnd,
  onSaved,
  onDeleted,
  readOnly = false,
  selectable = false,
  isSelected = false,
  onSelect,
  onLongPress,
  selectOnly = false,
  compact = false,
  collections = [],
  venueCollectionIds = [],
  onToggleCollection,
  onSaveToMine,
  savedToMine = false,
}: Props) {
  const [savingToMine, setSavingToMine] = useState(false);
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const endPress = () => { if (press.current) window.clearTimeout(press.current.timer); };
  const [editName, setEditName] = useState(venue.name);
  const [editAddress, setEditAddress] = useState(venue.address);
  const [editType, setEditType] = useState<VenueType>(venue.type);
  const [editTags, setEditTags] = useState<string[]>((venue.tags ?? []).map((t) => t));
  const [tagInput, setTagInput] = useState('');
  // Two-tap delete: the first tap arms it, the second confirms. Cheap
  // protection against a mis-tap on a card full of adjacent controls.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      await deleteSavedVenue(venue.id);
      onDeleted?.(venue.id);
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };
  const [editCollection, setEditCollection] = useState(venue.collection ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEdit = () => {
    setEditName(venue.name);
    setEditAddress(venue.address);
    setEditType(venue.type);
    setEditTags((venue.tags ?? []).map((t) => t));
    setTagInput('');
    setEditCollection(venue.collection ?? '');
    setError(null);
    onEditStart();
  };

  const handleCancel = () => {
    setEditName(venue.name);
    setEditAddress(venue.address);
    setEditType(venue.type);
    setEditTags((venue.tags ?? []).map((t) => t));
    setTagInput('');
    setEditCollection(venue.collection ?? '');
    setError(null);
    onEditEnd();
  };

  const addTag = () => {
    const tag = tagInput.trim().toLowerCase();
    if (!tag || editTags.includes(tag)) {
      setTagInput('');
      return;
    }
    setEditTags([...editTags, tag]);
    setTagInput('');
  };

  const removeTag = (tag: string) => {
    setEditTags(editTags.filter((t) => t !== tag));
  };

  const handleSave = async () => {
    if (!editName.trim() || !editAddress.trim()) {
      setError('Name and address are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateSavedVenue(venue.id, {
        name: editName.trim(),
        address: editAddress.trim(),
        type: editType,
        tags: editTags,
        collection: editCollection.trim() || null,
        // Rating and Mark visited live on the venue page now; an old note is kept as it is.
      });
      if (editAddress.trim() !== venue.address.trim()) {
        const coords = await geocodeAddress(editAddress.trim());
        if (coords) {
          await updateSavedVenueCoords(venue.id, coords.lat, coords.lon);
          updated.lat = coords.lat;
          updated.lon = coords.lon;
        } else {
          updated.lat = null;
          updated.lon = null;
        }
      }
      onSaved(updated);
      onEditEnd();
    } catch {
      setError('Failed to update venue');
    } finally {
      setSaving(false);
    }
  };

  if (isEditing) {
    return (
      <div className="rounded-lg border border-input bg-card p-4">
        {error && (
          <p className="mb-3 rounded-lg border border-destructive-text/30 bg-destructive-soft px-3 py-2 text-xs text-destructive-text">
            {error}
          </p>
        )}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Name</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Address</label>
            <AddressInput
              value={editAddress}
              onChange={setEditAddress}
              ariaLabel="Address"
              className="w-full rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Type</label>
            <CategoryPicker type={editType} tags={editTags} onChange={(value) => { setEditType(value.type); setEditTags(value.tags); }} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Tags</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="Add a tag (e.g. pho, pizza)"
                className="flex-1 rounded-lg border border-input bg-card dark:bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
              <button
                onClick={addTag}
                type="button"
                aria-label="Add tag"
                className="btn-add px-3"
              >
                <Plus size={16} />
              </button>
            </div>
            {editTags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {editTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground"
                  >
                    {tagLabel(tag)}
                    <button
                      onClick={() => removeTag(tag)}
                      type="button"
                      className="text-muted-foreground transition-colors hover:text-destructive-text"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          {collections.length > 0 && onToggleCollection && (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Collections</label>
              <div className="flex flex-wrap gap-1.5">
                {collections.map((c) => {
                  const isMember = venueCollectionIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      onClick={() => onToggleCollection(c.id)}
                      type="button"
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all active:scale-90 ${
                        isMember
                          ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                          : 'border-border bg-background text-muted-foreground hover:border-input'
                      }`}
                    >
                      {isMember ? <Check size={10} /> : <Plus size={10} />}
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="mt-4 flex gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary btn-sm flex-1"
          >
            <Save size={16} /> {saving ? 'Saving...' : 'Save'}
          </button>
          <button
            onClick={handleCancel}
            disabled={saving}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-transparent py-2.5 text-sm font-medium text-muted-foreground transition-all active:scale-95 disabled:opacity-50"
          >
            <X size={16} /> Cancel
          </button>
        </div>
        {onDeleted && (
          <button
            type="button"
            onClick={handleDelete}
            onBlur={() => setConfirmDelete(false)}
            disabled={saving || deleting}
            className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border py-2.5 text-sm font-medium transition-all active:scale-95 disabled:opacity-50 ${
              confirmDelete
                ? 'border-destructive-text bg-destructive-soft text-destructive-text'
                : 'border-destructive-text/30 bg-transparent text-destructive-text hover:bg-destructive-soft'
            }`}
          >
            <Trash2 size={16} />
            {deleting ? 'Removing…' : confirmDelete ? 'Tap again to remove this venue' : 'Remove venue'}
          </button>
        )}
      </div>
    );
  }

  const tags = venue.tags ?? [];
  const venueCollections = collections.filter((c) => venueCollectionIds.includes(c.id));

  return (
    <div
      role={selectOnly ? 'button' : undefined}
      tabIndex={selectOnly ? 0 : undefined}
      aria-pressed={selectOnly ? isSelected : undefined}
      aria-label={selectOnly ? `${isSelected ? 'Selected' : 'Select'} ${venue.name}` : undefined}
      onKeyDown={selectOnly ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(); } } : undefined}
      onPointerDown={onLongPress ? (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        endPress();
        const state = { x: e.clientX, y: e.clientY, fired: false, timer: 0 };
        state.timer = window.setTimeout(() => { state.fired = true; navigator.vibrate?.(15); onLongPress(); }, 500);
        press.current = state;
      } : undefined}
      onPointerMove={onLongPress ? (e) => { const p = press.current; if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) endPress(); } : undefined}
      onPointerUp={onLongPress ? endPress : undefined}
      onPointerCancel={onLongPress ? endPress : undefined}
      onPointerLeave={onLongPress ? endPress : undefined}
      onContextMenu={onLongPress ? (e) => e.preventDefault() : undefined}
      onClickCapture={onLongPress || selectOnly ? (e) => {
        // The tap that ends a long press, or any tap while choosing, never opens the venue.
        if (press.current?.fired) { press.current = null; e.preventDefault(); e.stopPropagation(); return; }
        if (selectOnly) { e.preventDefault(); e.stopPropagation(); onSelect?.(); }
      } : undefined}
      style={onLongPress ? { WebkitTouchCallout: 'none' } : undefined}
      onClick={selectable && !selectOnly ? onSelect : onOpen ? (e) => { if (!(e.target as HTMLElement).closest('button,a,input,select')) onOpen(); } : undefined}
      className={`adventure-card group relative flex min-w-0 flex-col items-start rounded-lg border [overflow-wrap:anywhere] ${compact ? 'gap-3 p-3' : 'gap-4 p-4 sm:flex-row'} ${
        selectable || selectOnly ? 'cursor-pointer active:scale-[0.98]' : ''
      } ${onLongPress ? 'select-none' : ''} ${
        isSelected
          ? 'border-primary bg-primary-soft'
          : 'border-border bg-card hover:border-input'
      }`}
    >
      {selectOnly && <span aria-hidden="true" className={`absolute right-3 top-3 z-10 flex size-7 items-center justify-center rounded-full border-2 ${isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>{isSelected && <Check size={16} strokeWidth={3} />}</span>}
      <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly} className={compact ? 'h-32 w-full' : 'h-44 w-full sm:h-32 sm:w-32'} />
      <div className="min-w-0 w-full flex-1">
        <h3 className={`${compact ? 'pr-12' : 'pr-8'} font-semibold text-foreground`}>{onOpen ? <button className="text-left" onClick={onOpen}>{venue.name}</button> : venue.name}</h3>
        <p className="mt-1 flex items-start gap-1 text-sm text-muted-foreground">
          <MapPin size={13} className="mt-1 shrink-0 text-muted-foreground" /> {venue.address}{(venue.lat == null || venue.lon == null) && <UnconfirmedAddressMark />}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {/* Visited, rating and note are the owner's own; other members don't see them. */}
          {!readOnly && venue.visited && (
            <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success"><CheckCircle2 size={11} /> Visited</span>
          )}
          {!readOnly && venue.rating && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-foreground"><Star size={11} fill="currentColor" /> {venue.rating}/5</span>
          )}
          {venueCollections.map((c) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-bold text-primary-soft-foreground"
            >
              <Folder size={10} /> {c.name}
            </span>
          ))}
          <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
            {CATEGORY_EMOJI[categoryOf(venue)]} {CATEGORY_LABELS[categoryOf(venue)]}
          </span>
          {displayTags(tags).map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-ai-soft px-2 py-0.5 text-xs font-medium text-ai-soft-foreground"
            >
              <Tag size={12} />
              {tagLabel(tag)}
            </span>
          ))}
        </div>
        {!readOnly && venue.personal_note && <p className="mt-2 line-clamp-2 text-xs italic text-muted-foreground">“{venue.personal_note}”</p>}
        <CheckItOut link={venue.link} variant="pill" className="mt-2" />
        {readOnly && onSaveToMine && (
          savedToMine ? (
            <p className="mt-3 flex w-fit items-center gap-1.5 text-xs font-semibold text-success">
              <Check size={13} /> In your venues
            </p>
          ) : (
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                setSavingToMine(true);
                try { await onSaveToMine(); } finally { setSavingToMine(false); }
              }}
              disabled={savingToMine}
              className="mt-3 flex w-fit items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-xs font-medium text-foreground transition-all hover:bg-muted active:scale-95 disabled:opacity-50"
            >
              <Plus size={13} /> {savingToMine ? 'Saving…' : 'Save to my venues'}
            </button>
          )
        )}
      </div>
      {!readOnly && !selectOnly && <button
        onClick={(e) => {
          e.stopPropagation();
          handleEdit();
        }}
        aria-label="Edit venue"
        className="absolute right-3 top-3 flex size-11 items-center justify-center rounded-full border border-border bg-card text-primary-text transition-all hover:bg-primary-soft"
      >
        <Pencil size={14} />
      </button>}
      {isSelected && !selectOnly && (
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
      )}
    </div>
  );
}
