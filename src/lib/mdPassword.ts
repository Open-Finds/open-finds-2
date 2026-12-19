import { parseLocalDate } from './time';
import { isUndecided } from './noDate';

const SKIP = new Set(['a', 'an', 'and', 'at', 'for', 'in', 'of', 'on', 'the', 'to', 'with', 'my', 'our', 'plan', 'out', 'little', 'adventure']);
/** The same ideas every time the same event is shown, so they don't change under your finger. */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; return (h % 10000) / 10000; };
}

const EXTRAS = ['party', 'crew', 'night', 'fun', 'squad', 'vibes'];

/**
 * MD's Settings, tracker 26: a few password ideas for a private event, from its name and date (such as "sushi1912").
 * Easy to say out loud, at least 6 characters, and different from each other.
 */
export function passwordIdeas(plan: { id?: string; title: string; date: string }, pick: () => number = seeded(`${plan.id ?? ''}${plan.title}${plan.date}`)): string[] {
  const words = plan.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/)
    .filter(word => word.length > 2 && !SKIP.has(word));
  const base = words[0] ?? 'catchup';
  const second = words[1];
  const day = isUndecided(plan) ? '' : (() => { const d = parseLocalDate(plan.date); return `${d.getDate()}${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const extra = EXTRAS[Math.floor(pick() * EXTRAS.length) % EXTRAS.length];
  const number = String(10 + Math.floor(pick() * 90));
  const ideas = [
    `${base}${day || number}`,
    second ? `${base}${second}` : `${base}${extra}`,
    `${extra}${base}${number}`,
  ].map(idea => idea.slice(0, 64)).map(idea => idea.length >= 6 ? idea : `${idea}${number}`.padEnd(6, '1'));
  return [...new Set(ideas)];
}
