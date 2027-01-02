import { describe, expect, it, vi } from 'vitest';

vi.mock('../_shared/auth.ts', () => ({ requireUser: vi.fn(), serviceClient: vi.fn() }));
vi.mock('../_shared/ratelimit.ts', () => ({ consumeRateLimit: vi.fn() }));
vi.stubGlobal('Deno', { env: { get: () => '' }, serve: () => {} });
const { collabAccounts } = await import('./index');

// The header markup Instagram's embed page served on 15 Dec 2026, with the links shortened.
const collabHeader = (first: string, second: string) => '<div class="Header"><div class="HeaderText"><div class="CollabUsernameRow">' +
  `<a class="CollabUsername" href="https://www.instagram.com/${first}/"><span class="UsernameText">${first}</span></a>` +
  '<span class="CollabSeparator">and</span>' +
  `<a class="Username" href="https://www.instagram.com/${second}/"><span class="UsernameText CollabUsernameText">${second}</span></a></div>` +
  '<div class="HeaderSecondaryContent"><span>SHINE YOUR LIGHT</span></div></div></div>';
const soloHeader = '<div class="HeaderText"><a class="Username" href="#"><span class="UsernameText">westwoodnewtown</span></a></div>';
const caption = '<div class="Caption"><a class="CaptionUsername" href="#">eunicexplores</a><br />add this spot to your list in Leichhardt</div>';

describe('collabAccounts', () => {
  it('reads both accounts of a collab post, poster first', () => {
    expect(collabAccounts(collabHeader('eunicexplores', 'aperitivosyd') + caption)).toEqual(['eunicexplores', 'aperitivosyd']);
  });

  it('is empty for a post from one account, a changed page or no page, and ignores names elsewhere on the page', () => {
    expect(collabAccounts(soloHeader + '<span class="UsernameText">someone_else</span>')).toEqual([]);
    expect(collabAccounts('<html>login</html>')).toEqual([]);
    expect(collabAccounts(null)).toEqual([]);
    expect(collabAccounts(collabHeader('same', 'same'))).toEqual([]);
    expect(collabAccounts(collabHeader('a b<i>', 'x'))).toEqual([]);
  });
});
