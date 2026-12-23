import { describe, expect, it } from 'vitest';
import { placePath, postFromParam, publicPostLink } from './publicRecommendation.js';

describe("a venue page link that carries its post", () => {
  it('keeps a public post, without tracking', () => {
    expect(placePath('v1', 'https://www.instagram.com/reel/AbC_1-2/?igsh=secret#x')).toBe('/place/v1?post=www.instagram.com/reel/AbC_1-2');
    expect(postFromParam('www.instagram.com/reel/AbC_1-2')).toBe('https://www.instagram.com/reel/AbC_1-2');
    expect(publicPostLink('https://www.tiktok.com/@some.one/video/123')).toBe('https://www.tiktok.com/@some.one/video/123');
  });
  it('drops everything else', () => {
    for (const bad of [null, undefined, '', 'http://www.instagram.com/reel/x', 'https://evil.example/reel/x', 'https://www.instagram.com.evil.example/reel/x',
      'https://www.instagram.com/some.person', 'https://www.google.com/maps/place/x', 'javascript:alert(1)', 'https://www.instagram.com/reel/"><script>']) {
      expect(publicPostLink(bad)).toBeNull();
      expect(placePath('v1', bad)).toBe('/place/v1');
    }
    expect(postFromParam(['www.instagram.com/reel/x'])).toBeNull();
  });
});
