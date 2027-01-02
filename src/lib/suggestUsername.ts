/** "Zoë Smith" → "zoe_smith". Empty when the name has no letters a username can hold. */
export function usernameFrom(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20).replace(/_+$/, '');
}

/** A free username made from somebody's name, with a number when it is taken. Never made from their email, which is private. */
export async function suggestUsername(name: string, isFree: (username: string) => Promise<boolean>, random = Math.random): Promise<string> {
  const base = usernameFrom(name);
  if (!base) return '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const next = attempt ? `${base}${10 + Math.floor(random() * 990)}` : base;
    if (await isFree(next)) return next;
  }
  return '';
}
