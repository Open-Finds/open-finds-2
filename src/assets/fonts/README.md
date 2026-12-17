# Font assets

Functional UI uses Bricolage Grotesque, a variable WOFF2 in three parts, each fetched only when a page needs its letters: `bricolage-grotesque.woff2` (English and Western European), `-latin-ext` (Central and Eastern European, Turkish…) and `-vietnamese`. They are unaltered files from [Google Fonts](https://fonts.google.com/specimen/Bricolage+Grotesque), under the SIL Open Font License in `public/licenses/BRICOLAGE-GROTESQUE-OFL.txt`.

Graffiti headings use **Unsaved Brush** (`unsaved-brush.woff2`): Knewave plus 224 accented Latin letters it lacks (Vietnamese, Polish, Czech, Turkish, Baltic, romanised names), made from Knewave's own strokes by `scripts/fonts/build-unsaved-brush.py`. To change a letter, edit that script and run it again. Scripts it cannot cover (Chinese, Japanese, Korean, Thai, Arabic…) fall back to the device's own font in bold; see the note in `src/theme.css`.

`knewave-regular.ttf` is the unaltered source, kept only as the script's input; it is not shipped. Source: [Google Fonts Knewave directory](https://github.com/google/fonts/tree/main/ofl/knewave). Both are under the [SIL Open Font License](https://github.com/google/fonts/blob/main/ofl/knewave/OFL.txt), included in `public/licenses/KNEWAVE-OFL.txt`. The licence reserves the name "Knewave", so the altered font must keep its own name. No Google Fonts runtime connection or npm font dependency is needed.

The Pixel art theme's headings use **Unsaved Pixel** (`unsaved-pixel.ttf`), drawn for this app from the letter grids in `scripts/fonts/build-unsaved-pixel.mjs`; no other font was used. It covers Vietnamese, Central and Eastern European, Turkish and Baltic names. Letters it lacks fall back to Bricolage Grotesque.

Which font a theme's headings use is set once, as `--look-title` in `src/looks.css`, for every page.
