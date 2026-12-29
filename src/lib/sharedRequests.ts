/**
 * One request for the same thing asked at the same moment.
 *
 * Different parts of a screen often need the same answer at once (saved places, friends, settings). While a read is on
 * its way, anyone asking for exactly the same thing waits for that one. Nothing is kept once it has arrived: the next
 * ask is a new request, so a refresh is always fresh.
 *
 * "Exactly the same" includes who is asking (the sign-in is one of the headers), so no answer ever crosses accounts.
 * Anything that changes data starts a new page: a read asked for after it never gets an answer from before it.
 */
type Send = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Database functions that only read. Anything not named here is treated as a change. */
const READ_FUNCTIONS = new Set(['get_public_profiles', 'for_you_places', 'get_shared_plan', 'my_memories', 'album_highlights', 'album_facts', 'my_credits', 'mates_album_news', 'mates_activity']);

function isRead(url: string, method: string) {
  if (method === 'GET' || method === 'HEAD') return url.includes('/rest/v1/');
  const name = /\/rest\/v1\/rpc\/(\w+)/.exec(url)?.[1];
  return method === 'POST' && !!name && READ_FUNCTIONS.has(name);
}

export function shareRequests(send: Send): Send {
  let onTheirWay = new Map<string, Promise<Response>>();
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    if (!isRead(url, method)) {
      // Before and after: what was asked during the change may have been answered from before it.
      onTheirWay = new Map();
      try { return await send(input, init); } finally { onTheirWay = new Map(); }
    }
    // A request its caller can cancel is its own, and so is one whose content cannot be compared.
    if (init?.signal || (init?.body != null && typeof init.body !== 'string') || (typeof input === 'object' && !(input instanceof URL))) return send(input, init);
    const key = JSON.stringify([method, url, [...new Headers(init?.headers).entries()].sort(), init?.body ?? null]);
    const asked = onTheirWay;
    let answer = asked.get(key);
    if (!answer) {
      answer = send(input, init).finally(() => { asked.delete(key); });
      asked.set(key, answer);
    }
    // Everyone reads their own copy: an answer can be read only once.
    return (await answer).clone();
  };
}
