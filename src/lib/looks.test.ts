import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fixedMode, LOOKS, quokkaArt } from './looks';

const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const css = read('src/looks.css');
const tokens = (source: string, selector: string) => {
  const found: Record<string, string> = {};
  for (const block of source.split(`${selector} {`).slice(1)) {
    for (const [, name, value] of block.slice(0, block.search(/\n\s*\}/)).matchAll(/--([a-z-]+):\s*([^;]+);/g)) found[name] = value;
  }
  return found;
};
const base = { ...tokens(read('src/index.css'), ':root'), ...tokens(read('src/theme.css'), ':root') };
const dark = { ...tokens(read('src/index.css'), '.dark'), ...tokens(read('src/theme.css'), '.dark') };

const luminance = (hsl: string) => {
  const [h, s, l] = hsl.split(/\s+/).map(parseFloat);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - (s / 100) * Math.min(l / 100, 1 - l / 100) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
};

describe.each(LOOKS.filter(look => look.id !== 'graffiti'))('$name theme', look => {
  it('has its styles and every picture', () => {
    expect(css).toContain(`[data-look='${look.id}'] {`);
    for (const pose of ['wave', 'search'] as const) expect(existsSync(`public${quokkaArt(look.id, pose)}`)).toBe(true);
    if (look.preview) expect(existsSync(`public${look.preview}`)).toBe(true);
  });

  it('keeps all its text readable', () => {
    const all: Record<string, string> = { ...base, ...(look.mode === 'dark' ? dark : {}), ...tokens(css, `\n[data-look='${look.id}']`) };
    const colour = (name: string): string => all[name].replace(/^var\(--([a-z-]+)\)$/, (_, other) => colour(other));
    const pairs = ['background', 'card', 'popover', 'muted'].flatMap(page => ['foreground', 'muted-foreground'].map(text => [text, page]))
      .concat(['background', 'card'].flatMap(page => ['primary-text', 'accent-highlight', 'info', 'destructive-text'].map(text => [text, page])))
      .concat(['primary', 'ai', 'info', 'destructive', 'primary-soft', 'ai-soft'].map(fill => [`${fill}-foreground`, fill]));
    const poor = pairs.map(([text, page]) => {
      const [a, b] = [luminance(colour(text)), luminance(colour(page))].sort((x, y) => y - x);
      return { pair: `${text} on ${page}`, contrast: Math.round((a + 0.05) / (b + 0.05) * 100) / 100 };
    }).filter(({ contrast }) => contrast < 4.5);
    expect(poor).toEqual([]);
  });
});

it('Simple is readable in the dark too', () => {
  const night: Record<string, string> = { ...base, ...dark, ...tokens(css, "[data-look='simple']"), ...tokens(css, ".dark[data-look='simple']") };
  const ratio = (a: string, b: string) => { const [x, y] = [luminance(night[a]), luminance(night[b])].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const page of ['background', 'card', 'muted']) for (const text of ['foreground', 'muted-foreground', 'info']) expect(ratio(text, page), `${text} on ${page}`).toBeGreaterThan(4.5);
  for (const words of ['foreground', 'info']) expect(ratio(words, 'simple-button')).toBeGreaterThan(4.5);
});

it('every picture the styles ask for exists', () => {
  const urls = [...css.matchAll(/url\('(\/brand\/[^']+)'\)/g)].map(m => m[1]);
  expect(urls.length).toBeGreaterThan(10);
  expect(urls.filter(url => !existsSync(`public${url}`))).toEqual([]);
});

it('index.html knows each theme\u2019s one mode, so the app opens in the right colours', () => {
  const listed = read('index.html').match(/var modes = \{([^}]+)\}/)![1];
  const modes = Object.fromEntries([...listed.matchAll(/(\w+): '(\w+)'/g)].map(m => [m[1], m[2]]));
  expect(modes).toEqual(Object.fromEntries(LOOKS.filter(fixedMode).map(look => [look.id, fixedMode(look)])));
});
