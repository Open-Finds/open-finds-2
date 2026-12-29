import { expect, it } from 'vitest';
import { LEGAL, type LegalId } from './legal';
import { LEGAL_IDS, legalHtml } from './legalHtml';

it.each(LEGAL_IDS)('the public %s page has all its words, says it is a draft and works without the app', (id: LegalId) => {
  const page = new DOMParser().parseFromString(legalHtml(id), 'text/html');
  const text = page.body.textContent ?? '';
  for (const part of LEGAL[id].parts) for (const line of [part.heading ?? '', ...(part.text ?? []), ...(part.list ?? [])]) expect(text).toContain(line);
  expect(text).toContain('Draft.');
  expect(page.querySelectorAll('script')).toHaveLength(0);
  expect(page.querySelector('nav a[href="/"]')).toBeTruthy();
});

it('never fills in the business name or contact email with a guess', () => {
  const all = LEGAL_IDS.map(legalHtml).join('');
  expect(all).toContain('[business name]');
  expect(all).toContain('[contact email]');
  expect(all).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
  expect(all).not.toMatch(/mailto:|Pty Ltd/i);
});
