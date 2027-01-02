import { expect, it } from 'vitest';
import { MAX_VENUES } from './aiSave';
import { DID_YOU_KNOW, shuffledTips } from './tips';

it('mixes the quokka tips: each one once, no swiping tip, and never the same one twice in a row', () => {
  const tips = shuffledTips();
  expect([...tips].sort()).toEqual([...DID_YOU_KNOW].sort());
  expect(DID_YOU_KNOW.join(' ')).not.toMatch(/swip/i);
  expect(DID_YOU_KNOW.join(' ')).toContain(`up to ${MAX_VENUES} venues`);
  for (let i = 0; i < 60; i++) expect(shuffledTips(DID_YOU_KNOW[0])[0]).not.toBe(DID_YOU_KNOW[0]);
});
