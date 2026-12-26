import { describe, expect, it } from 'vitest';
import { appVersionLabel } from './appVersion';

describe('appVersionLabel', () => {
  it('shows the version and the APK build number', () => {
    expect(appVersionLabel('1.2.1', '45')).toBe('Version 1.2.1 (build 45)');
  });

  it('shows only the version for a website build, and nothing without a version', () => {
    expect(appVersionLabel('1.2.1', '')).toBe('Version 1.2.1');
    expect(appVersionLabel('', '45')).toBe('');
  });

  it('reads the version from package.json', () => {
    expect(appVersionLabel()).toMatch(/^Version \d+\.\d+\.\d+/);
  });
});
