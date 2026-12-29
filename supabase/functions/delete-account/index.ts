import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { json, preflight } from "../_shared/cors.ts";
import { requireUser, serviceClient } from "../_shared/auth.ts";
import { consumeRateLimit } from "../_shared/ratelimit.ts";

/**
 * Delete my account.
 *
 *   check    what would happen, and whether something has to be settled first
 *   delete   deletes the caller's own account, with `confirm: "DELETE"`
 *
 * Whose account it is comes only from the verified sign-in, never from the request. The service role is needed because
 * the work reaches closed tables, auth.users and other people's storage rules; every call below is for that one person.
 * The database does its part all or nothing (20270119120000_delete_account.sql). Photos follow: any that could not be
 * removed stay on the list in account_file_removals, and the next deletion tries them again.
 */
type Db = ReturnType<typeof serviceClient>;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PAGE = 100;

/** Every file in a folder, however deep. */
async function filesIn(db: Db, bucket: string, folder: string): Promise<string[]> {
  const found: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage.from(bucket).list(folder, { limit: PAGE, offset });
    if (error) throw error;
    for (const item of data ?? []) {
      const path = `${folder}/${item.name}`;
      // A folder has no id of its own.
      if (item.id) found.push(path); else found.push(...await filesIn(db, bucket, path));
    }
    if ((data?.length ?? 0) < PAGE) return found;
  }
}

async function removeFiles(db: Db): Promise<number> {
  const { data, error } = await db.from("account_file_removals").select("bucket, path").order("created_at").limit(500);
  if (error) throw error;
  let left = 0;
  for (const { bucket, path } of (data ?? []) as { bucket: string; path: string }[]) {
    try {
      const folder = path.endsWith("/") ? path.slice(0, -1) : null;
      // Only ever one person's or one plan's folder, never a whole bucket.
      if (folder !== null && !UUID.test(folder)) throw new Error("Unexpected folder");
      const files = folder === null ? [path] : await filesIn(db, bucket, folder);
      for (let i = 0; i < files.length; i += PAGE) {
        const { error: failed } = await db.storage.from(bucket).remove(files.slice(i, i + PAGE));
        if (failed) throw failed;
      }
      const { error: kept } = await db.from("account_file_removals").delete().eq("bucket", bucket).eq("path", path);
      if (kept) throw kept;
    } catch (err) {
      left++;
      console.error("[delete-account] photos left", bucket, (err as Error).message);
    }
  }
  return left;
}

export async function handleRequest(req: Request): Promise<Response> {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "POST only" }, 405);
  const auth = await requireUser(req);
  if (!auth.ok) return json(req, { error: auth.error }, auth.status);

  const body = await req.json().catch(() => null) as { action?: unknown; confirm?: unknown } | null;
  const action = body?.action;
  if (action !== "check" && action !== "delete") return json(req, { error: "Unknown action" }, 400);
  if (action === "delete" && body?.confirm !== "DELETE") return json(req, { error: "Type DELETE to confirm" }, 400);

  const limit = await consumeRateLimit(`delete-account-${action}`, auth.user.id, action === "check" ? 30 : 5, 60 * 60, { failClosed: true });
  if (!limit.allowed) return json(req, { error: "Too many tries. Wait a little and try again." }, 429, { "Retry-After": String(limit.retryAfter) });

  try {
    const db = serviceClient();
    const { data: found, error: unchecked } = await db.rpc("account_deletion_check", { p_user: auth.user.id });
    if (unchecked) throw unchecked;
    if (action === "check") return json(req, found);
    if (found?.blocked) return json(req, { error: "Something has to be settled first", blocked: found.blocked }, 409);

    const { error } = await db.rpc("delete_account", { p_user: auth.user.id });
    if (error) throw error;
    // The account is gone. Photos that cannot be removed right now are still on the list.
    const left = await removeFiles(db).catch((err) => { console.error("[delete-account] photo list", (err as Error).message); return 1; });
    console.log("[delete-account] done", JSON.stringify({ photos_left: left }));
    return json(req, { deleted: true });
  } catch (err) {
    console.error("[delete-account]", (err as Error).message);
    return json(req, { error: "Your account could not be deleted. Nothing was changed. Please try again." }, 500);
  }
}

Deno.serve(handleRequest);
