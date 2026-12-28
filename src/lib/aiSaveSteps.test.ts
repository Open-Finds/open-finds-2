import { expect, it } from 'vitest';
import { linkSteps, screenshotSteps, type AiSaveStep } from './aiSaveSteps';
import { MAX_VENUES } from './aiSave';
import type { ExtractedVenueItem } from './openai';

const items = (n: number) => Array.from({ length: n }, () => ({ name: 'A' }) as ExtractedVenueItem);
const said = (steps: AiSaveStep[]) => steps.map(({ label, state }) => `${state}: ${label}`);

it('goes through the four steps in order', () => {
  expect(said(linkSteps({}))).toEqual(['now: Opening the link', 'later: Reading the caption', 'later: Finding the venue', 'later: Confirming on Google Maps']);
  expect(said(linkSteps({ checkedSaved: true, identification: { metadata: {} as never } }))[2]).toBe('now: Finding the venue');
  // The AI has read a name, but it is not settled yet: still looking.
  expect(said(linkSteps({ checkedSaved: true, identification: { metadata: {} as never }, candidates: items(1) }))[2]).toBe('now: Finding the venue');
  expect(said(linkSteps({ checkedSaved: true, identification: { metadata: {} as never }, candidates: items(1), finding: 'done' }))).toEqual(['done: Opening the link', 'done: Reading the caption', 'done: Finding the venue', 'now: Confirming on Google Maps']);
});

it('leaves out a step that does not run, instead of ticking it', () => {
  expect(said(linkSteps({ checkedSaved: true }, { mapsLink: true }))).toEqual(['done: Opening the link', 'now: Confirming on Google Maps']);
  // The post could not be opened, so the search went on from the words the phone sent.
  expect(said(linkSteps({ checkedSaved: true, candidates: items(1), finding: 'done' }))).toEqual(['done: Opening the link', 'done: Finding the venue', 'now: Confirming on Google Maps']);
});

it('counts several venues, never more than are checked', () => {
  const find = (n: number) => linkSteps({ checkedSaved: true, identification: { metadata: {} as never }, candidates: items(n), finding: 'done' })[2].label;
  expect(find(1)).toBe('Finding the venue');
  expect(find(3)).toBe('Finding 3 venues');
  expect(find(25)).toBe(`Finding ${MAX_VENUES} venues`);
});

it('stops at the step that failed', () => {
  expect(linkSteps({ checkedSaved: true }, { stopped: true }).map((s) => s.state)).toEqual(['done', 'stopped', 'later', 'later']);
  expect(screenshotSteps({ stopped: true }).map((s) => s.state)).toEqual(['stopped', 'later', 'later']);
  expect(screenshotSteps({ venues: 0, stopped: true }).map((s) => s.state)).toEqual(['done', 'stopped', 'later']);
});

it('screenshots have their own first step', () => {
  expect(said(screenshotSteps({ venues: 3 }))).toEqual(['done: Reading your screenshots', 'done: Finding 3 venues', 'now: Confirming on Google Maps']);
});
