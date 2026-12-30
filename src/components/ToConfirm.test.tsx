import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { AiSaveItem } from '../lib/aiSaveInbox';
import { ToConfirm, toConfirm } from './ToConfirm';

const row = (name: string) => ({ venue: { name, address: '', type: 'activity', link: null, lat: null, lon: null }, verified: false });
const item = (over: object = {}) => ({ link: 'https://facebook.com/x', at: 1, finished: true, result: { rows: ['Cao Bang', 'Lang Biang', 'Ha Giang'].map(row), candidates: [] }, saved: { 0: { id: 's' } }, ...over }) as unknown as AiSaveItem;

it('Places reminds me of the ones not confirmed yet, and opens them (founder, 30 Dec 2026)', async () => {
  const onOpen = vi.fn(), one = item();
  render(<ToConfirm items={[one]} onOpen={onOpen} />);
  await userEvent.click(screen.getByRole('button', { name: /2 places to confirm.*Lang Biang, Ha Giang/ }));
  expect(onOpen).toHaveBeenCalledWith(one);
});
it('says nothing when all are saved, still searching, or nothing was found', () => {
  expect([item({ doneAt: 2 }), item({ finished: false }), item({ result: { candidates: [] } })].map((i) => toConfirm(i))).toEqual([0, 0, 0]);
  // Saved already, on another phone.
  render(<ToConfirm items={[item()]} saved={[{ name: 'Lang Biang', address: '' }]} onOpen={vi.fn()} />); expect(screen.getByRole('button', { name: /1 place to confirm.*Ha Giang/ })).toBeInTheDocument();
  const { container } = render(<ToConfirm items={[item({ doneAt: 2 })]} onOpen={vi.fn()} />); expect(container).toBeEmptyDOMElement();
});
