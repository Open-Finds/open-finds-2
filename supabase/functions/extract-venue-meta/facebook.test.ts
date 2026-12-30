import { expect, it } from 'vitest';
import { facebookAuthor, facebookCaption } from './facebook';

const caption = 'If you love the outdoors, save these 10 Vietnam trips for 2027! 🇻🇳🌿\n\nFrom mountain roads to "national" parks, Vietnam is full of places.\n\n🇻🇳 1. Ha Giang Loop\n🇻🇳 2. Tà Xùa';
const page = (...texts: string[]) => texts.map(text => `<script>{"message":{"text":${JSON.stringify(text)},"ranges":[]}}</script>`).join('');
/** As Facebook writes it: emoji as codes, cut short, with three dots. */
const summary = 'If you love the outdoors, save these 10 Vietnam trips for 2027! &#x1f1fb;&#x1f1f3;&#x1f33f;\n\nFrom mountain roads to &quot;national&quot; parks, Vietnam is...';

it('reads the whole caption, past where the summary stops', () => {
  expect(facebookCaption(page(caption), summary)).toBe(caption);
});

it("never takes another post's text from the same page", () => {
  expect(facebookCaption(page('Hidden among the mountains of Sa Pa, this Starbucks', caption), summary)).toBe(caption);
  expect(facebookCaption(page('Hidden among the mountains of Sa Pa, this Starbucks'), summary)).toBeNull();
});

it('keeps the summary when there is nothing safe to match', () => {
  expect(facebookCaption(page('So good'), 'So good')).toBeNull();
  expect(facebookCaption(page(caption), null)).toBeNull();
  expect(facebookCaption(null, summary)).toBeNull();
  expect(facebookCaption('"message":{"text":"If you love \\x"}', summary)).toBeNull();
});

it('reads a caption with codes for accents, and caps an endless one', () => {
  expect(facebookCaption('"message":{"text":"C\\u00e0 ph\\u00ea in Newtown"}', 'C&#xe0; ph&#xea; in Newtown')).toBe('Cà phê in Newtown');
  expect(facebookCaption(page('Best in Sydney '.repeat(900)), 'Best in Sydney Best...')).toHaveLength(5000);
});

it('names the account from a reel title', () => {
  expect(facebookAuthor('10K views · 127 reactions | Save these | now | Vietnam Express Sapa')).toBe('Vietnam Express Sapa');
  expect(facebookAuthor('SydneyGuide')).toBeNull();
  expect(facebookAuthor(null)).toBeNull();
});
