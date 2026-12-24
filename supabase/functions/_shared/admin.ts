import { serviceClient } from "./auth.ts";

/**
 * Admins have no daily limits in Quick Find (founder, 24 Dec 2026); hourly caps still hold. Any problem reading it means no.
 * Service role justification: the role decides what may be spent, so it is read on the server, for the verified caller only.
 */
export async function isAdmin(userId: string): Promise<boolean> {
  try {
    const { data } = await serviceClient().from("profiles").select("role").eq("id", userId).maybeSingle();
    return data?.role === "admin";
  } catch {
    return false;
  }
}
