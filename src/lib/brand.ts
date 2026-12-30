/** The founder's logo of 18 Dec 2026, path for path, in flat colour. Every earlier logo is a prototype: never use one (founder, 30 Dec 2026). */
export const BRAND = { name: 'The Unsaved', tagline: "Don't just save it. Live it." } as const;
/** A sticker on either background: white letters with a black outline on light, black letters with a white edge on dark. */
export const brandAssets = {
  light: { mark: '/brand/logomark-light.svg', wordmark: '/brand/logo-light.svg' },
  dark: { mark: '/brand/logomark-dark.svg', wordmark: '/brand/logo-dark.svg' },
} as const;
