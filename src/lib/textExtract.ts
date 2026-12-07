import { callAI, normalizeType, PLAIN_MODEL } from './openai';
import { attemptIdFor } from './attemptId';
import { localDate } from './planner';
import type { SavedVenue } from './supabase';

/**
 * MD's Settings, trackers 10 and 11: read a pasted message (a group chat invite, a caption) for the venue and, when it is
 * an event, its name, date and times. The AI always gives its best guess of the place, even when nothing can confirm it,
 * so the person sees what it thinks instead of an empty form.
 */
export type TextExtraction = {
  /** Event name, or the venue name when it is only a place. */
  title: string;
  /** YYYY-MM-DD, or '' when the text gives no date. */
  date: string;
  /** HH:MM (24 h), or ''. */
  startTime: string;
  endTime: string;
  venueName: string;
  /** Street address, or the suburb/city the text gives, or ''. */
  address: string;
  type: SavedVenue['type'];
  isEvent: boolean;
  /** Anything else worth keeping (BYO, what to bring). */
  notes: string;
};

const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const text = (value: unknown, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export function cleanExtraction(raw: unknown): TextExtraction {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const venueName = text(value.venue_name);
  const title = text(value.title) || venueName;
  return {
    title,
    date: isDate(value.date) ? value.date : '',
    startTime: isTime(value.start_time) ? value.start_time : '',
    endTime: isTime(value.end_time) ? value.end_time : '',
    venueName,
    address: text(value.address, 300),
    type: normalizeType(value.category) ?? 'food',
    isEvent: value.is_event === true,
    notes: text(value.notes, 500),
  };
}

export async function extractFromText(message: string, today = localDate()): Promise<TextExtraction> {
  const body = message.trim().slice(0, 4000);
  if (!body) throw new Error('Paste some text first.');
  const attemptId = await attemptIdFor(`text:${body}`).catch(() => undefined);
  const answer = await callAI([
    {
      role: 'system',
      content: `You read a message someone pasted (often a group chat invite) and pull out the place and event details.
Today is ${today} (Australia/Sydney). Dates written like 19/12 are day/month. A date with no year is the next time that date comes.
Answer with JSON only:
{"title": event name, or the venue name if it is just a place,
 "is_event": true if it describes something happening at a time,
 "date": "YYYY-MM-DD" or "",
 "start_time": "HH:MM" 24-hour or "", "end_time": "HH:MM" or "",
 "venue_name": your best guess of the venue or place, even if unsure (never empty when any place is mentioned),
 "address": street address if given, else the suburb or city if given or obvious, else "",
 "category": one of food, drinks, dessert, activity, cafe, nightlife, other,
 "notes": short extra details such as BYO or what to bring, or ""}
Never invent a street address. Keep names as written.`,
    },
    { role: 'user', content: body },
  ], { purpose: 'extract', model: PLAIN_MODEL, responseFormat: 'json_object', attemptId, temperature: 0 });
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer);
  } catch {
    throw new Error("Couldn't read the AI's answer. Try again.");
  }
  return cleanExtraction(parsed);
}

/** A Google Maps search link for a place, used as the saved venue's source when it came from pasted text. */
export function mapsLink(name: string, address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address].filter(Boolean).join(', '))}`;
}
