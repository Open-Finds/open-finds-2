import { Bookmark, Camera, CalendarPlus, ClipboardPaste, ImagePlus, Zap, type LucideIcon } from 'lucide-react';
import { PlanIcon } from '../components/PlanIcon';
import { QUICK_ACTIONS, type QuickAction } from './mdSettings';

/** MD's Settings, tracker 8: the icon for each thing the middle button can open. */
export const QUICK_ICONS: Record<QuickAction, LucideIcon | typeof PlanIcon> = {
  quickFind: Zap, saveLink: Bookmark, uploadImage: ImagePlus, takePhoto: Camera, pasteText: ClipboardPaste, createPlan: PlanIcon, quickEvent: CalendarPlus,
};

/** The middle button's label and icon: Quick Find, the one ticked action, or "Quick" for a menu. */
export function quickButtonFace(actions: QuickAction[]): { label: string; Icon: LucideIcon | typeof PlanIcon } {
  if (actions.length > 1) return { label: 'Quick', Icon: Zap };
  const action = QUICK_ACTIONS.find(item => item.id === actions[0]) ?? QUICK_ACTIONS[0];
  const short: Record<QuickAction, string> = { quickFind: 'Quick Find', saveLink: 'Save', uploadImage: 'Upload', takePhoto: 'Photo', pasteText: 'Paste', createPlan: 'Plan', quickEvent: 'Event' };
  return { label: short[action.id], Icon: QUICK_ICONS[action.id] };
}
