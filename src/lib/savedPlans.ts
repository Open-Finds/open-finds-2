/**
 * Other people's plans kept on this phone (founder, 10 Dec): saved without
 * signing in, or before the account list is available. Signing in moves them
 * to the account (fetchSavedPlanIds in supabase.ts).
 */
const KEY = 'unsaved:saved-plans';

export function readLocalSavedPlans(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
  } catch { return []; }
}
function write(ids: string[]): void {
  localStorage.setItem(KEY, JSON.stringify(ids));
}
/** Throws when the phone can't store it, so nobody is told it's saved when it isn't. */
export function addLocalSavedPlan(id: string): void {
  write([...new Set([...readLocalSavedPlans(), id])]);
}
export function removeLocalSavedPlan(id: string): void {
  const ids = readLocalSavedPlans();
  if (ids.includes(id)) write(ids.filter((x) => x !== id));
}
