# Brand artwork

## The logo: use only this one (founder, 30 December 2026)

The logo is the SVG set the founder supplied on 18 December 2026, kept untouched in `supplied/2026-12-18/`. **Every earlier logo is a prototype. Never use one.** That means the other files in `supplied/`, and `home-wordmark`, `sidebar-orbit`, `orbit-standalone`, `wordmark-dark` and `wordmark-light` here. Nothing in the app points at them.

- `logo-light.svg`, `logomark-light.svg`: for light backgrounds. White letters, black outline.
- `logo-dark.svg`, `logomark-dark.svg`: for dark backgrounds. Black letters, white edge.
- `logomark.svg`: the pin without the edge. The app icons, the Android opening screen and `the-unsaved-mark.png` are drawn from it.

They are the supplied paths, unchanged. Colours: pin, star and underline `#ff620a`, ring `#8440f0`, letters white on light, black on dark. No colour fade.

## Quokka in flat colour (30 December 2026)

`quokka/wave.webp` and `quokka/search.webp` are the same drawings without soft shading, with a black line and an orange backpack. All three have a white edge with a thin black line round it. `quokka/together.webp` is two full-body poses from the founder's own sheet: the left one winks, the right one waves with both eyes open. The harbour behind them is drawn in `EventCover.tsx`.

# Earlier notes (about the prototypes)

Current local UI uses the user-supplied files under `supplied/`, copied byte-for-byte on 29 October 2026.

- `icon-color-transparent.svg`: icon-only UI, authentication and welcome mark.
- `icon-small-transparent.svg`: smaller icon-only UI and browser favicon.
- `horizontal-logo.png`: supplied `05-horizontal-banner (1).png`, displayed intact in the header/sidebar; it already includes the icon and tagline.
- Remaining mono/light/dark SVGs: available for appropriate future surfaces, not switched automatically or forced into the interface.

`src/lib/brand.ts` controls the in-app assets. `index.html` points the favicon at the small SVG. No supplied artwork was recoloured, cropped or generated. The SVGs passed a bounded scan for scripts, handlers, foreign objects and external resources.

The PNG named `07-full-logo-transparent` is actually opaque and contains a visible checkerboard, so it is not used. Glass variants, reel thumbnails and social previews are not needed on everyday planning screens. A separate graffiti wordmark SVG without a tagline would improve very-small header clarity; the current horizontal PNG is retained intact until supplied.

Temporary generated mock assets were moved outside the application into the task's `work/superseded-brand-preview` folder, and are not shipped by the build. Previous reports describe historical previews. Faint background repeats were removed following the user's clarification that the intended watermark was the wordmark/logo. The charcoal/jagged UI remains.

Original legacy mark, Apple/PWA and native Android launcher icons remain unchanged; reconcile those through a dedicated export/installed-app check. No native build, deployment or migration was performed.

## Themes (16 December 2026)

`looks/` holds each theme's Home scene, the sky other pages show, its paper grain and its picture in Settings. `quokka/` holds the founder's quokka waving and searching, redrawn in each theme's style (no prefix: Graffiti). The magnifying glass was added to the supplied thinking pose. Styles: `src/looks.css`; list: `src/lib/looks.ts`.

## Stickers (29 December 2026)

`wordmark-light-sticker.webp` and `orbit-standalone-sticker.webp` are the originals with the quokka's white edge added around them, as wide on screen as the quokka's (about 1.5px at the sizes they are shown). The artwork itself and the originals are unchanged. There is no sticker of `wordmark-dark.webp`: white letters with a white edge run together, so the app shows the black-letter sticker on dark too.
