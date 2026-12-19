import type { ChecklistItem, SharedChecklistItem } from './eventChecklist';
import type { ChecklistTemplate } from './mdSettings';

/** Tracker 41: helpers for MD's checklist (headings, templates, sharing just the checklist). */
export const newChecklistId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** A template's items as a new checklist: fresh ids, nothing ticked. */
export function fromTemplate(template: ChecklistTemplate): ChecklistItem[] {
  return template.items.map(item => ({ ...item, id: newChecklistId(), done: false }));
}

/** What a template keeps: the items, headings and their settings, none ticked. */
export function toTemplateItems(items: ChecklistItem[]): ChecklistItem[] {
  return items.map(({ id, text, kind, shared, contribute }) => ({ id, text, done: false,
    ...(kind ? { kind } : {}), ...(shared === false ? { shared } : {}), ...(contribute ? { contribute } : {}) }));
}

/** "Share checklist": the shared items only, under their headings, with who has got each one. */
export function checklistShareText(title: string, items: (ChecklistItem | SharedChecklistItem)[], link: string): string {
  const lines = [`${title} checklist`];
  for (const item of items) {
    if (item.shared === false) continue;
    if (item.kind === 'heading') { lines.push('', item.text); continue; }
    const got = 'takers' in item ? item.takers.filter(t => t.contributed).map(t => t.name) : [];
    lines.push(`${item.done ? '☑' : '☐'} ${item.text}${got.length ? ` (got it: ${got.join(', ')})` : ''}`);
  }
  if (link) lines.push('', link);
  return lines.join('\n');
}
