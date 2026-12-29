import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { sendPush, type PushMessage } from "./webpush.ts";

/**
 * Sends queued notifications (notifications.push_state = 'pending') to phones
 * and browsers, following the plan approved on 20 Dec 2026:
 * - each person's switches (notification_settings: main switch + 5 groups),
 * - no buzz 10pm-8am Sydney, except event-day reminders (data.urgent),
 * - several of the same kind waiting together become one buzz,
 * - anything older than a day is dropped (it is still in the bell).
 */

export type Category = "plans" | "reminders" | "friends" | "ai_save" | "suggestions";
type Settings = { push_on: boolean } & Record<Category, boolean>;
type Row = {
  id: string; user_id: string; type: string; title: string; body: string | null;
  data: Record<string, unknown> | null; group_key: string | null; push_after: string;
};

const DEFAULTS: Settings = { push_on: true, plans: true, reminders: true, friends: true, ai_save: true, suggestions: false };

/** Mirrors public.notification_category(). null: bell only. */
export function categoryOf(type: string): Category | null {
  if (["plan_invite", "plan_date_set", "plan_changed", "plan_canceled", "rsvp", "join_request", "cohost_added"].includes(type)) return "plans";
  if (["event_tomorrow", "event_soon", "rsvp_nudge", "review_reminder", "event_rate", "decide_date", "event_week", "birthday"].includes(type)) return "reminders";
  if (["friend_request", "friend_accepted", "post_comment", "photo_comment", "memory_photos", "memory_added", "collection_shared"].includes(type)) return "friends";
  if (type === "weekend_nudge") return "suggestions";
  return null;
}

export function isQuietHour(now: Date = new Date()): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(now));
  return hour >= 22 || hour < 8;
}

/** Where a tap goes: always a page inside the app. */
export function urlFor(type: string, data: Record<string, unknown>): string {
  const given = typeof data.url === "string" ? data.url : "";
  if (given.startsWith("/") && !given.startsWith("//")) return given;
  if (typeof data.plan_id === "string") return "/#/plan/" + data.plan_id;
  if (type.startsWith("friend_")) return "/#/friends";
  if (type.startsWith("post_") || type.startsWith("photo_") || type.startsWith("memory_")) return "/#/discover";
  if (type === "collection_shared") return "/#/venues";
  return "/";
}

/** One buzz for a group of waiting notifications. */
export function compose(rows: Row[]): PushMessage {
  const latest = rows[rows.length - 1];
  const data = { ...(latest.data ?? {}) };
  const tag = latest.group_key ?? undefined;
  const base = { url: urlFor(latest.type, data), ...(tag ? { tag } : {}) };
  if (rows.length === 1) return { title: latest.title, body: latest.body ?? "", data: { ...data, ...base } };
  if (rows.every((r) => r.type === "rsvp")) {
    const lines = rows.map((r) => r.title.replace(/!$/, "")).join(", ");
    return { title: rows.length + " people replied", body: lines.length > 140 ? lines.slice(0, 137) + "…" : lines, data: { ...data, ...base } };
  }
  return { title: latest.title, body: (latest.body ?? "") + " (+" + (rows.length - 1) + " more)", data: { ...data, ...base } };
}

/** Whether a notification for this person may buzz now, later (quiet hours) or not at all. */
export async function pushGate(db: SupabaseClient, userId: string, type: string, urgent = false, now = new Date()): Promise<"now" | "later" | "off"> {
  const category = categoryOf(type);
  if (!category) return "off";
  const { data } = await db.from("notification_settings").select("*").eq("user_id", userId).maybeSingle();
  const s = { ...DEFAULTS, ...(data ?? {}) } as Settings;
  if (!s.push_on || !s[category]) return "off";
  return isQuietHour(now) && !urgent ? "later" : "now";
}

export async function dispatchPending(db: SupabaseClient, now = new Date()): Promise<{ sent: number; off: number; skipped: number; held: number }> {
  const { data, error } = await db.from("notifications")
    .select("id, user_id, type, title, body, data, group_key, push_after")
    .eq("push_state", "pending").lte("push_after", now.toISOString())
    .order("push_after", { ascending: true }).limit(500);
  if (error) throw new Error("Could not read waiting notifications: " + error.message);
  const rows = (data ?? []) as Row[];
  if (rows.length === 0) return { sent: 0, off: 0, skipped: 0, held: 0 };

  const dayAgo = now.getTime() - 24 * 3600 * 1000;
  const stale = rows.filter((r) => Date.parse(r.push_after) < dayAgo).map((r) => r.id);
  if (stale.length) await db.from("notifications").update({ push_state: "skipped" }).in("id", stale).eq("push_state", "pending");
  const fresh = rows.filter((r) => Date.parse(r.push_after) >= dayAgo);

  const users = [...new Set(fresh.map((r) => r.user_id))];
  const { data: prefs } = users.length
    ? await db.from("notification_settings").select("*").in("user_id", users)
    : { data: [] };
  const settings = new Map(((prefs ?? []) as ({ user_id: string } & Settings)[]).map((p) => [p.user_id, { ...DEFAULTS, ...p }]));
  const quiet = isQuietHour(now);

  const off: string[] = [];
  const groups = new Map<string, Row[]>();
  let held = 0;
  for (const r of fresh) {
    const category = categoryOf(r.type);
    const s = settings.get(r.user_id) ?? DEFAULTS;
    if (!category || !s.push_on || !s[category]) { off.push(r.id); continue; }
    if (quiet && r.data?.urgent !== true) { held++; continue; }
    const key = r.user_id + "|" + (r.group_key ?? r.id);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  if (off.length) await db.from("notifications").update({ push_state: "off" }).in("id", off).eq("push_state", "pending");

  let sent = 0;
  for (const group of groups.values()) {
    // Claim first, so two runs never buzz the same notification twice.
    const { data: claimed } = await db.from("notifications").update({ push_state: "sent" })
      .in("id", group.map((r) => r.id)).eq("push_state", "pending").select("id");
    const ids = new Set(((claimed ?? []) as { id: string }[]).map((c) => c.id));
    const mine = group.filter((r) => ids.has(r.id));
    if (!mine.length) continue;
    await sendPush(db, [mine[0].user_id], compose(mine));
    sent++;
  }
  return { sent, off: off.length, skipped: stale.length, held };
}
