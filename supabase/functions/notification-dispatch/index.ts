import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { serviceClient } from "../_shared/auth.ts";
import { dispatchPending } from "../_shared/dispatch.ts";

/**
 * Sends the notifications that are waiting (plan changes, reminders, grouped
 * replies). Called every minute by pg_cron (20261230120000), which proves
 * itself with app_secrets.CRON_SECRET. Trusted scheduled job with no caller
 * input: the service role reads the queue and each person's switches, and
 * only ever sends a person their own notifications.
 */
export async function handleRequest(req: Request): Promise<Response> {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const db = serviceClient();
  const { data: secret } = await db.from("app_secrets").select("value").eq("key", "CRON_SECRET").maybeSingle();
  const given = req.headers.get("x-cron-secret") ?? "";
  if (!secret?.value || given !== secret.value) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }
  try {
    const result = await dispatchPending(db);
    console.log("[notification-dispatch]", JSON.stringify(result));
    return new Response(JSON.stringify(result), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    console.error("[notification-dispatch] failed", (err as Error).message);
    return new Response(JSON.stringify({ error: "Could not send notifications" }), { status: 500 });
  }
}

Deno.serve(handleRequest);
