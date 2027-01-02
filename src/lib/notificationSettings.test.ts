import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { aiSaveMayNotify } from './notificationSettings';

beforeEach(() => localStorage.clear());

it('AI Save shows its "ready" notification unless its switch or the main switch is off', () => {
  expect(aiSaveMayNotify()).toBe(true);
  localStorage.setItem('unsaved.notificationSettings', JSON.stringify({ ai_save: false }));
  expect(aiSaveMayNotify()).toBe(false);
  localStorage.setItem('unsaved.notificationSettings', JSON.stringify({ push_on: false, ai_save: true }));
  expect(aiSaveMayNotify()).toBe(false);
  localStorage.setItem('unsaved.notificationSettings', 'not json');
  expect(aiSaveMayNotify()).toBe(true);
});
