import { describe, expect, it } from 'vitest';
import { notificationPath } from './phonePush';

describe('where a phone notification tap goes', () => {
  it('opens pages inside the app', () => {
    expect(notificationPath('/#/plan/abc')).toBe('/plan/abc');
    expect(notificationPath('#/plan/abc/dashboard')).toBe('/plan/abc/dashboard');
    expect(notificationPath('/notifications')).toBe('/notifications');
  });
  it('never opens another site or a strange link', () => {
    expect(notificationPath('https://evil.example')).toBe('/');
    expect(notificationPath('//evil.example')).toBe('/');
    expect(notificationPath('javascript:alert(1)')).toBe('/');
    expect(notificationPath('/\\evil')).toBe('/');
    expect(notificationPath(undefined)).toBe('/');
    expect(notificationPath(42)).toBe('/');
  });
});
