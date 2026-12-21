import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { PushMessage } from "./webpush.ts";

/**
 * Phone notifications for the Android app, through Firebase Cloud Messaging.
 * The Firebase service-account file lives in the FCM_SERVICE_ACCOUNT function
 * secret (the whole JSON file). It is never logged or returned.
 */

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string };
export type FcmResult = { sent: number; failed: number; total: number; fcm?: "not_configured" | "misconfigured" };

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
let cached: { email: string; token: string; expires: number } | null = null;

export function parseServiceAccount(raw: string | undefined | null): ServiceAccount | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ServiceAccount>;
    if (typeof value.project_id !== "string" || !/^[a-z0-9-]{4,40}$/.test(value.project_id)) return null;
    if (typeof value.client_email !== "string" || !value.client_email.endsWith(".iam.gserviceaccount.com")) return null;
    if (typeof value.private_key !== "string" || !value.private_key.includes("PRIVATE KEY")) return null;
    return { project_id: value.project_id, client_email: value.client_email, private_key: value.private_key };
  } catch {
    return null;
  }
}

function b64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let text = "";
  for (const b of raw) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** A short-lived Google access token, signed with the service account's key (RS256 JWT). */
export async function accessToken(account: ServiceAccount, now = Date.now()): Promise<string> {
  if (cached && cached.email === account.client_email && cached.expires - 60_000 > now) return cached.token;
  const iat = Math.floor(now / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: GOOGLE_TOKEN_URL,
    iat,
    exp: iat + 3600,
  }));
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(header + "." + claims)));
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: header + "." + claims + "." + b64url(signature),
    }),
  });
  if (!res.ok) throw new Error("Google refused the service account (" + res.status + ")");
  const body = await res.json() as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("Google returned no access token");
  cached = { email: account.client_email, token: body.access_token, expires: now + (body.expires_in ?? 3600) * 1000 };
  return body.access_token;
}

/** FCM data values must all be strings. Only a page inside the app may be opened. */
function dataStrings(data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === null || v === undefined) continue;
    out[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  const url = out.url ?? "/";
  out.url = url.startsWith("/") && !url.startsWith("//") ? url : "/";
  return out;
}

/** Tokens Firebase says are gone: the app was removed or the phone reset. */
function isDeadToken(status: number, body: string): boolean {
  return status === 404 || body.includes("UNREGISTERED") || (status === 400 && body.includes("registration token"));
}

/**
 * Sends one phone notification to every Android phone the users have signed in
 * on, and forgets phones Firebase says are gone. Best-effort, like web push:
 * callers write the in-app notification first.
 */
export async function sendFcm(db: SupabaseClient, userIds: string[], message: PushMessage): Promise<FcmResult> {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
  if (!raw) return { sent: 0, failed: 0, total: 0, fcm: "not_configured" };
  const account = parseServiceAccount(raw);
  if (!account) {
    console.error("[fcm] FCM_SERVICE_ACCOUNT is not a valid service account file");
    return { sent: 0, failed: 0, total: 0, fcm: "misconfigured" };
  }
  if (userIds.length === 0) return { sent: 0, failed: 0, total: 0 };
  const { data: rows, error } = await db.from("device_push_tokens").select("token").in("user_id", userIds);
  if (error) {
    console.error("[fcm] could not read phones", error.message);
    return { sent: 0, failed: 0, total: 0 };
  }
  const tokens = (rows ?? []).map((r: { token: string }) => r.token);
  if (tokens.length === 0) return { sent: 0, failed: 0, total: 0 };

  let bearer: string;
  try {
    bearer = await accessToken(account);
  } catch (err) {
    console.error("[fcm] sign-in to Google failed", (err as Error).message);
    return { sent: 0, failed: tokens.length, total: tokens.length, fcm: "misconfigured" };
  }
  const data = dataStrings(message.data);
  const url = "https://fcm.googleapis.com/v1/projects/" + account.project_id + "/messages:send";
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  for (const token of tokens) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer },
        body: JSON.stringify({ message: {
          token,
          notification: { title: message.title, body: message.body },
          data,
          android: { priority: "high", notification: { tag: typeof message.data.tag === "string" ? message.data.tag : undefined } },
        } }),
      });
      if (res.ok) { sent++; continue; }
      failed++;
      if (isDeadToken(res.status, await res.text())) dead.push(token);
    } catch {
      failed++;
    }
  }
  if (dead.length > 0) await db.from("device_push_tokens").delete().in("token", dead);
  return { sent, failed, total: tokens.length };
}
