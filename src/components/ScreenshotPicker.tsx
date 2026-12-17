import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button } from './ui/button';
import { ScreenshotSaveDialog } from './ScreenshotSaveDialog';
import type { PlanVenues } from './PlanVenuesDialog';
import { MAX_SCREENSHOTS } from '../lib/aiSaveScreenshots';
import { shrinkImages } from '../lib/screenshotImages';
import { screenshotTip } from '../lib/screenshotTips';

/**
 * A button that picks several screenshots from the gallery and opens AI Save for screenshots.
 * For when the venue is only shown in a photo or video, not written in the caption.
 */
export function ScreenshotPicker({ onSaved, onPlan, className }: { onSaved?: () => void; onPlan?: PlanVenues; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [shots, setShots] = useState<{ images: string[]; count: number }>();

  return <div className={className}>
    <Button type="button" variant="outline" className="w-full" disabled={reading} onClick={() => input.current?.click()}>
      <ImagePlus aria-hidden="true" />{reading ? 'Opening screenshots…' : 'Save from screenshots'}
    </Button>
    <input ref={input} type="file" accept="image/*" multiple hidden data-testid="gallery-screenshot-input" onChange={event => {
      const files = [...(event.target.files ?? [])];
      event.target.value = '';
      if (!files.length) return;
      setReading(true);
      setError('');
      void shrinkImages(files, MAX_SCREENSHOTS).then(images => {
        if (images.length) setShots({ images, count: files.length });
        else setError("We couldn't open those pictures. Try other screenshots.");
      }).finally(() => setReading(false));
    }} />
    <p className="mt-1.5 text-small text-muted-foreground">
      Venue only shown in the video or photo? Add screenshots of it. {screenshotTip()}
    </p>
    {error && <p role="alert" className="mt-1.5 text-small text-destructive-text">{error}</p>}
    {shots && <ScreenshotSaveDialog onPlan={onPlan && ((venue, more) => { setShots(undefined); onPlan(venue, more); })} count={shots.count} loadImages={async () => shots.images}
      onClose={() => setShots(undefined)} onSaved={onSaved} />}
  </div>;
}
